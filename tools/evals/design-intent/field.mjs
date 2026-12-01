/** Allocate local receipt visibility before review and count independently audited merge outcomes. */
import { randomInt, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { decodeReceipt } from './score.mjs';

const token = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
const sha = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
const designHash = z.string().regex(/^[0-9a-f]{64}$/);
const truth = z.enum(['conforming', 'violating', 'indeterminate']);
const DAY = 86400000;
const WINDOW = 30 * DAY;
const enrollment = z.array(z.strictObject({
  id: token, pool: token, candidate: sha, designFile: z.string().min(1),
  receiptFile: z.string().min(1).nullable(),
})).min(1);
const observation = z.strictObject({
  id: token, asOf: z.iso.datetime(), activeReviewMinutes: z.number().nonnegative().nullable(),
  candidateJudgment: truth,
  disposition: z.enum(['merged', 'open', 'abandoned']), mergedAt: z.iso.datetime().nullable(),
  mergedSha: sha.nullable(), governingDesignSha256: designHash.nullable(), judgment: truth.nullable(),
});
const allocation = z.strictObject({
  version: z.literal(1), mode: z.enum(['trial', 'shadow']), enrolledAt: z.iso.datetime(),
  records: z.array(z.strictObject({
    id: token, pool: token, candidate: sha, designSha256: designHash, arm: z.enum(['visible', 'hidden']),
    receipt: z.record(z.string(), z.unknown()).nullable(), automaticClear: z.boolean().nullable(),
  })).min(1),
});
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });

function indexById(records) {
  const index = new Map(records.map(record => [record.id, record]));
  if (index.size !== records.length) throw new Error('Duplicate study identifier');
  return index;
}

/** Assign whole reviewer pools once so one pool sees only one policy. */
function allocatePools(cases, mode) {
  const pools = [...new Set(cases.map(item => item.pool))];
  if (mode === 'trial' && pools.length < 2) throw new Error('A visibility trial requires at least two reviewer pools');
  for (let n = pools.length; n > 1; n--) {
    const swap = randomInt(n);
    [pools[n - 1], pools[swap]] = [pools[swap], pools[n - 1]];
  }
  return new Map(pools.map((pool, i) => [pool, mode === 'trial' && i < Math.floor(pools.length / 2) ? 'visible' : 'hidden']));
}

/** Freeze a batch enrolled together. Keep the allocation and undisclosed receipts with the coordinator. */
export function allocate(mode, source, output) {
  if (!['trial', 'shadow'].includes(mode)) throw new Error('Use trial or shadow');
  const cases = enrollment.parse(readJson(source));
  indexById(cases);
  const pools = allocatePools(cases, mode);
  const records = cases.map(item => {
    const designSha256 = createHash('sha256').update(readFileSync(resolve(dirname(source), item.designFile))).digest('hex');
    const captured = item.receiptFile === null ? null : readJson(resolve(dirname(source), item.receiptFile));
    if (item.receiptFile !== null && (!captured || captured.headCommit !== item.candidate ||
      captured.designDigest !== designSha256 || !captured.receipt?.operationId || !captured.taskId)) {
      throw new Error('Capture does not identify the enrolled candidate, design and task for ' + item.id);
    }
    const receipt = captured?.receipt ?? null;
    const automaticClear = captured ? decodeReceipt(receipt, captured.taskId).clear : null;
    return { id: item.id, pool: item.pool, arm: pools.get(item.pool), candidate: item.candidate,
      designSha256, receipt, automaticClear };
  });
  const study = { version: 1, mode, enrolledAt: new Date().toISOString(), records };
  mkdirSync(output, { mode: 0o700 });
  const packets = join(output, 'review');
  mkdirSync(packets, { mode: 0o700 });
  save(join(output, 'allocation.json'), study);
  for (const { id, candidate, designSha256, arm, receipt } of records) {
    save(join(packets, id + '.json'), { id, candidate, designSha256, ...(arm === 'visible' ? { receipt } : {}) });
  }
  save(join(output, 'audit-input.json'), records.map(({ id, candidate, designSha256 }) => ({ id, candidate, designSha256 })));
}

/** Count all enrolled changes, even when an audit is missing or the observation window is still open. */
export function summarize(study, followup) {
  study = allocation.parse(study);
  const pools = new Map();
  for (const { pool, arm, receipt, automaticClear } of study.records) {
    if (pools.has(pool) && pools.get(pool) !== arm) throw new Error('Reviewer pool assigned to multiple arms');
    if ((receipt === null) !== (automaticClear === null)) throw new Error('Missing receipt or clearance status');
    pools.set(pool, arm);
  }
  const assigned = new Set(pools.values());
  if (study.mode === 'trial' ? assigned.size !== 2 : assigned.has('visible')) throw new Error('Invalid study arms');
  const observations = indexById(z.array(observation).parse(followup));
  const enrolled = indexById(study.records);
  for (const id of observations.keys()) if (!enrolled.has(id)) throw new Error('Unenrolled observation: ' + id);
  const start = Date.parse(study.enrolledAt);
  const cutoff = start + WINDOW;
  const arms = {};
  for (const record of study.records) {
    const arm = arms[record.arm] ??= { enrolled: 0, unavailableReceipts: 0, violatingMerges: 0, cleanMerges: 0,
      unknownMergeTruth: 0, noMergeWithinWindow: 0, incompleteFollowup: 0, abandonedAtFollowup: 0,
      timedChanges: 0, totalActiveMinutes: 0, candidateAudit: { conforming: 0, violating: 0, indeterminate: 0,
        conformingCleared: 0, violatingCleared: 0, indeterminateCleared: 0, missing: 0, missingCleared: 0 } };
    arm.enrolled++;
    if (record.receipt === null) arm.unavailableReceipts++;
    const audit = observations.get(record.id);
    const label = audit?.candidateJudgment ?? 'missing';
    arm.candidateAudit[label]++;
    if (record.automaticClear) arm.candidateAudit[label + 'Cleared']++;
    if (!audit) { arm.incompleteFollowup++; continue; }
    const asOf = Date.parse(audit.asOf);
    const merged = audit.disposition === 'merged';
    const mergeFields = [audit.mergedAt, audit.mergedSha, audit.governingDesignSha256, audit.judgment];
    if (asOf < start || mergeFields.some(field => (field !== null) !== merged)) {
      throw new Error('Inconsistent audit for ' + record.id);
    }
    const when = merged ? Date.parse(audit.mergedAt) : Infinity;
    if (merged && (when < start || when > asOf)) throw new Error('Merge outside observed period for ' + record.id);
    if (audit.activeReviewMinutes !== null) {
      arm.timedChanges++;
      arm.totalActiveMinutes += audit.activeReviewMinutes;
    }
    if (audit.disposition === 'abandoned') arm.abandonedAtFollowup++;
    if (when <= cutoff) {
      if (audit.judgment === 'violating') arm.violatingMerges++;
      else if (audit.judgment === 'conforming') arm.cleanMerges++;
      else arm.unknownMergeTruth++;
    } else if (asOf < cutoff) arm.incompleteFollowup++;
    else arm.noMergeWithinWindow++;
  }
  for (const arm of Object.values(arms)) {
    arm.violatingMergeRateBounds = [arm.violatingMerges / arm.enrolled,
      (arm.violatingMerges + arm.unknownMergeTruth + arm.incompleteFollowup) / arm.enrolled];
    arm.meanObservedActiveMinutes = arm.timedChanges ? arm.totalActiveMinutes / arm.timedChanges : null;
  }
  const result = { mode: study.mode, windowDays: 30, arms };
  if (study.mode === 'trial') {
    const a = arms.visible.violatingMergeRateBounds;
    const b = arms.hidden.violatingMergeRateBounds;
    result.visibleMinusHiddenRiskBounds = [a[0] - b[1], a[1] - b[0]];
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'allocate' && args.length === 3) allocate(...args);
  else if (action === 'summarize' && args.length === 2) console.log(JSON.stringify(summarize(readJson(args[0]), readJson(args[1])), null, 2));
  else throw new Error('Usage: field.mjs allocate <shadow|trial> <enrollment.json> <new-dir> | summarize <allocation.json> <followup.json>');
}
