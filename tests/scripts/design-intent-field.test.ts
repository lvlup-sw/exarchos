/** The field study keeps allocation blind to auditors and missing outcomes in the denominator. */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { allocate, summarize } from '../../tools/evals/design-intent/field.mjs';

const head = '1'.repeat(40);
const design = '2'.repeat(64);
const enrolledAt = '2026-08-01T00:00:00.000Z';
const roots: string[] = [];
const get = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function enrollment() {
  const root = mkdtempSync(join(tmpdir(), 'remit-field-'));
  roots.push(root);
  const ids = ['one', 'two', 'three'];
  const sourceDesign = 'Return zero when the inventory is empty.';
  writeFileSync(join(root, 'design.md'), sourceDesign);
  const designDigest = createHash('sha256').update(sourceDesign).digest('hex');
  writeFileSync(join(root, 'capture.json'), JSON.stringify({ headCommit: head, designDigest, taskId: 't1', receipt: {
    outcome: 'settled', operationId: 's1', acceptedTasks: ['t1'], findings: [],
    verification: [{ taskId: 't1', outcome: 'verified' }],
  } }));
  const cases = ids.map((id, i) => ({ id, pool: i < 2 ? 'a' : 'b', candidate: head, designFile: 'design.md', receiptFile: 'capture.json' }));
  const source = join(root, 'enroll.json');
  writeFileSync(source, JSON.stringify(cases));
  return { root, source, cases };
}

describe('local prospective design-intent study', () => {
  it('keeps a pool together, conceals control receipts and blinds the audit input', () => {
    const { root, source } = enrollment();
    const out = join(root, 'study');
    allocate('trial', source, out);
    const { records } = get(join(out, 'allocation.json'));
    expect(records[0].arm).toBe(records[1].arm);
    expect(records[0].arm).not.toBe(records[2].arm);
    for (const record of records) {
      const packet = get(join(out, 'review', record.id + '.json'));
      expect(Object.hasOwn(packet, 'receipt')).toBe(record.arm === 'visible');
      const blind = get(join(out, 'audit-input.json')).find((item: { id: string }) => item.id === record.id);
      expect(Object.keys(blind).sort()).toEqual(['candidate', 'designSha256', 'id']);
    }
    expect(() => allocate('trial', source, out)).toThrow();
  });

  it('keeps all shadow receipts silent and rejects a mismatched candidate', () => {
    const { root, source, cases } = enrollment();
    const out = join(root, 'shadow');
    allocate('shadow', source, out);
    expect(get(join(out, 'review/one.json'))).not.toHaveProperty('receipt');
    writeFileSync(source, JSON.stringify([{ ...cases[0], candidate: '3'.repeat(40) }]));
    expect(() => allocate('shadow', source, join(root, 'bad'))).toThrow(/candidate/);
  });

  it('counts timely violating merges, late merges, and unobserved outcomes by assignment', () => {
    const records = ['a', 'b', 'c', 'd'].map((id, index) => ({ id, pool: id, candidate: head, designSha256: design,
      arm: index < 2 ? 'hidden' : 'visible', receipt: null, automaticClear: null }));
    const base = { candidateJudgment: 'violating', disposition: 'merged', mergedSha: head,
      governingDesignSha256: design, judgment: 'violating', asOf: '2026-09-02T00:00:00.000Z', activeReviewMinutes: 5 };
    const audit = [{ ...base, id: 'a', mergedAt: '2026-08-05T00:00:00.000Z' },
      { ...base, id: 'c', mergedAt: '2026-09-01T00:00:00.000Z' },
      { ...base, id: 'd', mergedAt: '2026-08-03T00:00:00.000Z', judgment: 'indeterminate' }];
    const study = { version: 1, mode: 'trial', enrolledAt, records };
    const result = summarize(study, audit);
    expect(result.arms).toMatchObject({
      hidden: { enrolled: 2, violatingMerges: 1, incompleteFollowup: 1, violatingMergeRateBounds: [0.5, 1] },
      visible: { enrolled: 2, unknownMergeTruth: 1, noMergeWithinWindow: 1, violatingMergeRateBounds: [0, 0.5] },
    });
    expect(result).toMatchObject({ visibleMinusHiddenRiskBounds: [-1, 0] });
    expect(() => summarize(study, [...audit, audit[0]])).toThrow(/Duplicate/);
    expect(() => summarize({ ...study, enrolledAt: 'bad-date' }, audit)).toThrow();
    expect(() => summarize({ ...study, mode: 'shadow' }, audit)).toThrow(/arms/);
    expect(() => summarize(study, [{ ...audit[0], mergedAt: '2026-07-31T00:00:00.000Z' }])).toThrow(/outside/);
  });
});
