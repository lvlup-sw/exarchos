/**
 * The read of the design units must beat the read of the file of the record.
 * Prepare pins typed plans of 20 KB or more, and the test reads the context of each task and single units.
 * At the median, an answer holds at most 15% of the bytes of the record.
 * At the median, a call takes at most 300 ms.
 * A record under 4 KB, or an answer of more than half of the record, gives the path and the digest of the file.
 * The reads write nothing: prepare is the one call of the run that writes.
 *
 * The benchmarks tier has no `bun:sqlite` alias, so the file maps the module to the Node shim of the core tier.
 * @oracle-sources: ../../src/projections/views/design-units/read.ts, authored plans with a known size
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deriveLocalOperatorIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../src/events/store.js';
import { handleDesign } from '../../src/projections/views/design-units/read.js';
import { handlePrepare, type PrepareDeps } from '../../src/verbs/prepare/handler.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import type { DesignTask } from '../../src/workflow/design-record/schema.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';

vi.mock('bun:sqlite', async () => import('../helpers/fixtures/bun-sqlite-node.js'));

const BASE = 'codex/integration';
const HEAD = 'a'.repeat(40);

/** The smallest size of a large record, in bytes. */
const LARGE_RECORD_BYTES = 20 * 1024;

/** The largest median share of the bytes of the record in one answer. */
const MAX_MEDIAN_SHARE = 0.15;

/** The largest median time of one read, in milliseconds. */
const MAX_MEDIAN_MS = 300;

/** The time limit of the setup, which prepares each record. */
const SETUP_TIMEOUT_MS = 180_000;

/** The time limit of one case. */
const CASE_TIMEOUT_MS = 60_000;

/** The number of tasks of each large record. */
const TASK_COUNTS = [48, 96, 160] as const;

/** One paragraph of a requirement, so that the record holds prose beside the plan. */
function prose(n: number): string {
  return `Requirement ${n} keeps the ledger of each operator grant for the store, and each fold reads the rows in the order ` +
    `of the ledger. A rebuild gives the same rows as the commit, so the read of a unit gives the same text at each call.`;
}

/** A typed record with one requirement for each four tasks, one decision for each eight tasks, and the plan. */
function largeRecord(title: string, taskCount: number): string {
  const requirementCount = Math.ceil(taskCount / 4);
  const requirements = Array.from({ length: requirementCount }, (_, i) => `DR-${i + 1}`);
  const tasks: DesignTask[] = Array.from({ length: taskCount }, (_, i) => task(`T-${i + 1}`, {
    title: `Build part ${i + 1} of the store`,
    files: [`src/part-${i + 1}.ts`],
    testFiles: [`tests/part-${i + 1}.test.ts`],
    implements: [requirements[i % requirementCount] ?? 'DR-1'],
    blockedBy: i === 0 ? [] : ['T-1'],
    instructions: `Write part ${i + 1} of the store. Keep the fold of the rows in the order of the ledger.`,
    acceptance: [`Part ${i + 1} folds its rows.`, `Part ${i + 1} reads the same rows after a rebuild.`],
  }));
  const decisions = Array.from({ length: Math.ceil(taskCount / 8) }, (_, i) => ({
    id: `D-${i + 1}`, question: `Which order for part ${i + 1}?`, default: 'The order of the ledger.', status: 'approved',
    appliesTo: [requirements[i % requirementCount] ?? 'DR-1'], round: 1,
  }));
  const sections = requirements.map((id, i) => `### ${id}: Keep part ${i + 1}\n${prose(i + 1)}\n`).join('');
  const plan = { version: 1, requirements, decisions, tasks };
  return `# ${title}\nWhy the store exists.\n## Design & Rationale\n${sections}## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

/** A typed record under 4 KB. */
function smallRecord(): string {
  const plan = { version: 1, requirements: ['DR-1'], tasks: [task('solo', { title: 'Solo task', files: ['src/solo.ts'] })] };
  return `# Small\n## Design & Rationale\n### DR-1: Keep it\nKeep the ledger.\n## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

/** The value at the middle of a list of numbers. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] ?? Number.NaN : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** The sha256 digest of the bytes of a file, in the form of the answer. */
function fileDigest(bytes: Buffer): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** The methods of the event store that write a ledger row, a stream or a design unit row. */
const WRITERS = ['append', 'appendValidated', 'batchAppend', 'appendTrailAtomically', 'replaceDesignUnits',
  'fillDesignUnitsIfEmpty', 'registerStream', 'refreshSequence'] as const;

/** One prepared record: its stream, its checkout, the bytes of its file and its number of tasks. */
interface PreparedRecord {
  readonly stream: string;
  readonly checkout: string;
  readonly bytes: number;
  readonly taskCount: number;
}

let root = '';
let events: EventStore;
let ctx: DispatchContext;
const records: PreparedRecord[] = [];
const writes = new Map<string, number>();
let small: PreparedRecord;

/** Counts each call of a method of the event store that writes. */
function countWrites(store: EventStore): void {
  for (const name of WRITERS) {
    const original = store[name].bind(store) as (...args: unknown[]) => unknown;
    Object.defineProperty(store, name, {
      configurable: true,
      value: (...args: unknown[]) => {
        writes.set(name, (writes.get(name) ?? 0) + 1);
        return original(...args);
      },
    });
  }
}

/** The sum of the counted writes. */
function writeCount(): number {
  return [...writes.values()].reduce((sum, n) => sum + n, 0);
}

/** Prepares one stream from its own checkout, and returns the record. */
async function prepare(stream: string, text: string, taskCount: number): Promise<PreparedRecord> {
  const checkout = path.join(root, stream);
  await mkdir(checkout, { recursive: true });
  await writeFile(path.join(checkout, 'plan.md'), text);
  await events.append(stream, { type: 'workflow.started', schemaVersion: '1.1', data: {
    featureId: stream, workflowType: 'feature', initialPhase: 'delegate',
  } });
  await events.append(stream, { type: 'state.patched', data: { patch: { 'synthesis.integrationBranch': BASE } } });
  const deps: PrepareDeps = {
    now: () => '2026-12-03T00:00:00.000Z', catalogInvariants: () => [],
    scopeGit: {
      observe: async () => ({ kind: 'repository', toplevel: checkout, repository: path.join(checkout, '.git') }),
      commitOf: async (_checkout, ref) => ref.startsWith('refs/tags/') ? { kind: 'absent' } : { kind: 'commit', commit: HEAD },
      isAncestor: async () => ({ kind: 'ancestor' }),
    },
  };
  const identity = deriveLocalOperatorIdentity(ctx.stateDir);
  const dispatch = mintDispatchContext(undefined, snapshotCallerAuthorization(identity,
    createInMemoryResolver(['fs:read', 'fs:write', 'shell:exec', 'remit'])));
  const result = await runWithDispatchContext(dispatch, () => handlePrepare({ featureId: stream, repoRoot: checkout, intent: {
    mode: 'compile', designRef: 'plan.md', approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout),
      designDigest: createHash('sha256').update(text).digest('hex') },
  } }, ctx.stateDir, ctx, deps));
  expect(result.success, JSON.stringify(result.error)).toBe(true);
  return { stream, checkout, bytes: Buffer.byteLength(text, 'utf8'), taskCount };
}

/** One timed read through the handler, with the bytes of its answer. */
async function timedRead(args: Record<string, unknown>, cwd: string): Promise<{ data: Record<string, unknown>; bytes: number; ms: number }> {
  const start = performance.now();
  const result = await handleDesign(args, { ...ctx, cwd });
  const ms = performance.now() - start;
  expect(result.success, JSON.stringify(result.error)).toBe(true);
  const data = result.data;
  if (typeof data !== 'object' || data === null) throw new Error('A design read returned no data.');
  return { data: data as Record<string, unknown>, bytes: Buffer.byteLength(JSON.stringify(data), 'utf8'), ms };
}

/** The rows that a read must not change: the ledger and the design unit rows of each stream. */
async function snapshotRows(): Promise<string> {
  const rows: unknown[] = [];
  for (const { stream } of [...records, small]) {
    rows.push({ stream, ledger: (await events.query(stream)).length, units: events.readDesignUnits(stream) });
  }
  return JSON.stringify(rows);
}

/** The first large record. */
function firstRecord(): PreparedRecord {
  const [record] = records;
  if (record === undefined) throw new Error('The benchmark prepared no large record.');
  return record;
}

beforeAll(async () => {
  root = makeTempDir('design-read-bench-');
  const stateDir = path.join(root, 'state');
  events = new EventStore(stateDir);
  await events.initialize();
  ctx = { stateDir, eventStore: events, enableTelemetry: false };
  countWrites(events);
  for (const count of TASK_COUNTS) records.push(await prepare(`large-${count}`, largeRecord(`Large ${count}`, count), count));
  small = await prepare('small', smallRecord(), 1);
}, SETUP_TIMEOUT_MS);

afterAll(async () => {
  events.close();
  await rmrfAsync(root);
});

describe('remit design beats the file read', () => {
  /** Each large record is 20 KB or more, and the small record is under 4 KB. The cases measure the records that the rule names. */
  it('EachLargeRecord_IsAtLeast20KB_AndTheSmallRecordIsUnder4KB', () => {
    expect(records).toHaveLength(TASK_COUNTS.length);
    for (const record of records) expect(record.bytes).toBeGreaterThanOrEqual(LARGE_RECORD_BYTES);
    expect(small.bytes).toBeLessThan(4096);
  });

  /** At the median, the context of a task and one unit return at most 15% of the record. The median time is at most 300 ms. */
  it('ContextOfATaskAndOneUnit_ReturnAtMost15PercentOfTheRecord_InAtMost300ms_AtTheMedian', async () => {
    const shares: number[] = [];
    const times: number[] = [];
    for (const record of records) {
      for (const taskId of ['T-1', `T-${Math.ceil(record.taskCount / 2)}`, `T-${record.taskCount}`]) {
        const { data, bytes, ms } = await timedRead({ featureId: record.stream, taskId }, record.checkout);
        expect(data.read).toBe('context');
        expect(data.fileRead).toBeUndefined();
        expect((data.units as unknown[]).length).toBeGreaterThan(1);
        shares.push(bytes / record.bytes);
        times.push(ms);
      }
      for (const id of ['T-2', 'DR-1', 'D-1']) {
        const { data, bytes, ms } = await timedRead({ id: [`${record.stream}#${id}`] }, record.checkout);
        expect(data.read).toBe('unit');
        expect(data.units as unknown[]).toHaveLength(1);
        shares.push(bytes / record.bytes);
        times.push(ms);
      }
    }
    expect(shares).toHaveLength(TASK_COUNTS.length * 6);
    expect(median(shares)).toBeLessThanOrEqual(MAX_MEDIAN_SHARE);
    expect(median(times)).toBeLessThanOrEqual(MAX_MEDIAN_MS);
  }, CASE_TIMEOUT_MS);

  /** An answer of more than half of the record gives the path and the digest of the file. It says that the file read is cheaper. */
  it('AnswerOverHalfOfTheRecord_ReturnsThePathAndDigestOfTheRecord', async () => {
    const record = firstRecord();
    const file = await readFile(path.join(record.checkout, 'plan.md'));
    const { data, bytes } = await timedRead({ featureId: record.stream, export: 'record', budget: 14000 }, record.checkout);
    expect(data.fileRead).toMatchObject({ path: 'plan.md', digest: fileDigest(file), bytes: record.bytes, reason: 'large-answer' });
    expect((data.fileRead as { answerBytes: number }).answerBytes * 2).toBeGreaterThan(record.bytes);
    expect(data.message).toMatch(/^The file read is cheaper/u);
    expect(data.markdown).toBeUndefined();
    expect(bytes).toBeLessThan(1024);
  }, CASE_TIMEOUT_MS);

  /** A record under 4 KB gives the path and the digest of the file for one unit. The unit keeps its state and has no intent part. */
  it('RecordUnder4KB_ReturnsThePathAndDigestOfTheRecord', async () => {
    const file = await readFile(path.join(small.checkout, 'plan.md'));
    const { data } = await timedRead({ id: ['small#DR-1'] }, small.checkout);
    expect(data.fileRead).toMatchObject({ path: 'plan.md', digest: fileDigest(file), bytes: small.bytes, reason: 'small-record' });
    expect(data.message).toMatch(/^The file read is cheaper/u);
    const units = data.units as Record<string, unknown>[];
    expect(units.map(unit => unit.reference)).toEqual(['small#DR-1@1']);
    expect(units[0]).not.toHaveProperty('intent');
    expect(units[0]).toHaveProperty('state');
  }, CASE_TIMEOUT_MS);

  /** With no file of the record, or a file with other bytes, under the working directory, the read gives the units from the store. */
  it('NoFileWithTheRecordBytes_ReturnsTheUnitsFromTheStore', async () => {
    const elsewhere = path.join(root, 'elsewhere');
    await mkdir(elsewhere, { recursive: true });
    const absent = await timedRead({ id: ['small#DR-1'] }, elsewhere);
    expect(absent.data.fileRead).toBeUndefined();
    expect((absent.data.units as { reference: string }[]).map(unit => unit.reference)).toEqual(['small#DR-1@1']);
    const changed = path.join(root, 'changed');
    await mkdir(changed, { recursive: true });
    await writeFile(path.join(changed, 'plan.md'), `${smallRecord()}\nAn edit after prepare.\n`);
    const edited = await timedRead({ id: ['small#DR-1'] }, changed);
    expect(edited.data.fileRead).toBeUndefined();
    expect((edited.data.units as unknown[]).length).toBe(1);
  }, CASE_TIMEOUT_MS);

  /** Prepare writes, and no read writes: each read leaves the ledger and the design unit rows as they were. */
  it('PrepareIsTheOneCallThatWrites_AndNoReadWrites', async () => {
    expect(writeCount()).toBeGreaterThan(0);
    writes.clear();
    const before = await snapshotRows();
    const record = firstRecord();
    const reads: Record<string, unknown>[] = [
      { featureId: record.stream, taskId: 'T-3' }, { id: [`${record.stream}#DR-2`] }, { files: ['src/part-4.ts'] },
      { query: 'operator grant' }, { featureId: record.stream }, { current: true, path: 'src/' },
      { history: `${record.stream}#T-1` }, { featureId: record.stream, export: 'decisions' },
      { featureId: record.stream, export: 'record', budget: 14000 }, { id: ['small#DR-1'] },
    ];
    for (const args of reads) await timedRead(args, record.checkout);
    expect(writeCount()).toBe(0);
    expect(await snapshotRows()).toBe(before);
  }, CASE_TIMEOUT_MS);
});
