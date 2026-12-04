/**
 * Settle folds each batch into the states and the results of the design units in its commit, and a rebuild gives the same rows.
 * The current and history reads of `remit design` then return the state and the result of each unit.
 * @oracle-sources: ../../src/projections/views/design-units/settled.ts, a real settle commit over a prepared capsule with a typed plan
 */
import { readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RemitCapsuleV1 } from '../../src/contract/capsule/remit-capsule.js';
import { runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import type { RunBundleStore } from '../../src/events/bundle/run-bundle-store.js';
import { WorkflowPreparedData } from '../../src/events/schemas.js';
import type { ToolResult } from '../../src/format.js';
import { handleDesign } from '../../src/projections/views/design-units/read.js';
import {
  backfillDesignUnits,
  backfillDesignUnitsOf,
  DesignUnitFoldError,
  readDesignUnit,
  readDesignUnitFold,
  rebuildDesignUnits,
} from '../../src/projections/views/design-units/store.js';
import { ContentAddressedStoreError } from '../../src/storage/artifacts/content-addressed-store.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../src/storage/sqlite/design-unit-rows.js';
import { handleSettle } from '../../src/verbs/settle/handler.js';
import type { DesignDecision } from '../../src/workflow/design-record/schema.js';
import {
  STREAM,
  bundleOf,
  capsuleWithTask,
  closeStore,
  correlation,
  executeDeps,
  openSeededStore,
  passingClaim,
  receiptOf,
  seedPassingStaticAnalysis,
  seedPrepared,
  settle,
  INTEGRATION_REF,
  baseValidCapsule,
  repository,
  scope,
  stateDir,
  store,
  wiring,
  withBuiltInDelegatedDecisions,
  worktreeOf,
} from '../helpers/capsule/settle-handler-fixture.js';
import { task as approvedTask } from '../helpers/capsule/prepared-authority.js';
import { settlementFixture, textOf } from '../helpers/capsule/settlement-fixture.js';
import { nodeTestProfile } from '../helpers/verification-profile.js';
import { contractRowsOf } from '../helpers/design-units/contract-rows.js';
import { commitPreparedCapsule } from '../../src/verbs/prepare/prepared-record.js';

const VERSION = 90;
const SECOND_TASK = 'task-second';
const CHOICE = { delegatedDecision: 'implementation-approach', statement: 'a table drives the parser', decision: 'D-parser' };

const DECISIONS: readonly DesignDecision[] = [
  { id: 'D-parser', question: 'How does the parser read the grammar?', default: 'A table drives it.', status: 'delegated', appliesTo: ['task-verify'], round: 1 },
  { id: 'D-store', question: 'Which store?', default: 'SQLite.', status: 'approved', appliesTo: ['DR-1'], round: 1 },
];

/** A capsule of design version `design-v1` that requires `task-verify` and a second task, with the delegated decisions of prepare. */
function unitCapsule(): RemitCapsuleV1 {
  const capsule = withBuiltInDelegatedDecisions(capsuleWithTask(SECOND_TASK, VERSION));
  return {
    ...capsule,
    identity: { ...capsule.identity, designVersion: 'design-v1' },
    settlementContract: { ...capsule.settlementContract, requiredResults: [SECOND_TASK, 'task-verify'] },
  };
}

/** A completed claim of the second task. */
function secondClaim(): Record<string, unknown> {
  return { taskId: SECOND_TASK, fields: { passed: true, worktreePath: worktreeOf(SECOND_TASK) }, evidence: [] };
}

/** The data of a successful design read. */
async function read(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const result: ToolResult = await handleDesign(args, wiring());
  expect(result.success, JSON.stringify(result.error)).toBe(true);
  return result.data as Record<string, unknown>;
}

const ref = (id: string) => `${STREAM}#${id}@1`;

/** The settle call of the batch `batchId` that accepts both tasks. */
function acceptedBatch(batchId: string): Record<string, unknown> {
  return { featureId: STREAM, capsuleVersion: VERSION, batchId, claims: [passingClaim(), secondClaim()] };
}

/** The bundle digest value of the first prepared row: the base capsule, older than the capsule of the units. */
async function olderPreparedDigest(): Promise<string> {
  const [row] = await store.query(STREAM, { type: 'workflow.prepared' });
  const value = WorkflowPreparedData.parse(row?.data).bundleRefs[0]?.digest.value;
  if (value === undefined) throw new Error('the older prepared row references no bundle');
  return value;
}

/** The bundle digest value of a settlement receipt. */
function digestOf(receipt: { readonly bundleRefs?: readonly { readonly digest: { readonly value: string } }[] }): string {
  const value = receipt.bundleRefs?.[0]?.digest.value;
  if (value === undefined) throw new Error('the receipt references no bundle');
  return value;
}

/** Deletes the blob of one digest from the bundle store, so custody no longer holds it. */
async function deleteBlob(value: string): Promise<void> {
  const files = await readdir(store.bundleStore.root, { recursive: true });
  const blob = files.find(file => path.basename(file) === value.slice(2));
  if (blob === undefined) throw new Error(`custody holds no blob of ${value}`);
  await unlink(path.join(store.bundleStore.root, blob));
}

/** The bundle store with a `resolve` that gives `bytes` for the digest `value`, and the digest value of each read. */
function servingFor(value: string, bytes: Buffer): { readonly bundles: RunBundleStore; readonly reads: string[] } {
  const reads: string[] = [];
  const real = store.bundleStore;
  const bundles = new Proxy(real, {
    get(target, key) {
      if (key === 'resolve') {
        return async (...args: Parameters<RunBundleStore['resolve']>) => {
          reads.push(args[0].value);
          if (args[0].value === value) return bytes;
          return target.resolve(...args);
        };
      }
      const member: unknown = Reflect.get(target, key, target);
      return typeof member === 'function' ? member.bind(target) : member;
    },
  });
  return { bundles, reads };
}

/** The batch ids of the results that the store of the stream holds. */
function resultBatches(): string[] {
  const batches = store.readDesignUnits(STREAM).results.map(row => (JSON.parse(row.result) as { batchId?: string }).batchId ?? '');
  return [...new Set(batches)];
}

/** The bundle store with a `resolve` that throws `error` for the digest `value`. */
function failingFor(value: string, error: Error): RunBundleStore {
  const real = store.bundleStore;
  return new Proxy(real, {
    get(target, key) {
      if (key === 'resolve') {
        return async (...args: Parameters<RunBundleStore['resolve']>) => {
          if (args[0].value === value) throw error;
          return target.resolve(...args);
        };
      }
      const member: unknown = Reflect.get(target, key, target);
      return typeof member === 'function' ? member.bind(target) : member;
    },
  });
}

/** The stream of a later workflow whose decision supersedes `task-verify` of the seeded workflow. */
const LATER = 'later-flow';

/**
 * Prepares the later workflow with a capsule compiled at `compiledAt`. Its decision supersedes `task-verify` of the seeded workflow.
 * The prepared row has the time `compiledAt`, so the superseded row of the earlier task has that time too.
 */
async function prepareLater(compiledAt: string): Promise<void> {
  const base = baseValidCapsule();
  const capsule = { ...base, identity: { ...base.identity, designVersion: 'design-v1' }, provenance: { ...base.provenance, compiledAt } };
  const tasks = [approvedTask('task-new')];
  const decisions: readonly DesignDecision[] = [{ id: 'D-replace', question: 'Which task verifies the result?', default: 'The new task.',
    status: 'approved', appliesTo: ['DR-1'], round: 1, supersedes: [`${STREAM}#task-verify`] }];
  const prepared = settlementFixture({ capsule, scope, baseRef: INTEGRATION_REF, baseCommit: repository.baseCommit,
    profile: nodeTestProfile(), tasks, designRecord: { reference: 'later.md', text: textOf(tasks, decisions) } });
  await runWithDispatchContext(correlation(), () => commitPreparedCapsule(wiring(), {
    streamId: LATER, operationId: 'seed:later', requestDigest: 'sha256:seed-later', workflowType: 'feature',
    capsule: prepared.capsule, definition: prepared.definition, plan: { digest: prepared.planDigest, designRecord: prepared.designRecord },
  }));
}

beforeEach(async () => {
  await openSeededStore();
  await seedPrepared(unitCapsule(), [], DECISIONS);
  await seedPassingStaticAnalysis(SECOND_TASK);
});

/** After each test, each unit, link, state and result row of the store must parse with the schemas of the package. */
afterEach(async () => {
  try {
    contractRowsOf(store);
  } finally {
    await closeStore();
  }
});

describe('design units at settle', () => {
  /**
   * The batch accepts both tasks. Each task is settled, with its result. The delegated decision holds the choice of the agent.
   * The approved decision of the requirement is settled under the batch. A rebuild from the ledger and custody gives the same rows.
   */
  it('Settle_AcceptedBatch_WritesTheStateAndTheResult_AndARebuildGivesTheSameRows', async () => {
    const receipt = receiptOf(await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-units',
      claims: [{ ...passingClaim(), rationale: [CHOICE] }, secondClaim()] }));
    expect(receipt.outcome).toBe('accepted-with-rationale');
    const tip = (await bundleOf(receipt)).integration?.tip;
    const written = store.readDesignUnits(STREAM);
    const settledRow = (await store.query(STREAM, { type: 'execution.settled' })).at(-1);
    const newest = (reference: string) => written.states.filter(state => state.reference === reference).at(-1);
    expect(newest(ref('task-verify'))).toMatchObject({ state: 'settled', eventType: 'execution.settled', sequence: settledRow?.sequence });
    expect(newest(ref(SECOND_TASK))?.state).toBe('settled');
    expect(newest(ref('task-later'))?.state).toBe('approved');
    expect(newest(ref('DR-1'))?.state).toBe('approved');
    const results = new Map(written.results.map(row => [row.reference, JSON.parse(row.result) as Record<string, unknown>]));
    expect(results.get(ref('task-verify'))).toEqual({
      kind: 'task', reference: ref('task-verify'), batchId: 'batch-units', status: 'completed', evidence: [],
      verification: [{ outcome: 'verified' }], ...(tip === undefined ? {} : { integrationTip: tip }),
      choices: [{ decision: ref('D-parser'), statement: CHOICE.statement }],
    });
    expect(results.get(ref('D-parser'))).toEqual({ kind: 'decision', reference: ref('D-parser'), batchId: 'batch-units', level: 'chosen',
      choices: [{ decision: ref('D-parser'), statement: CHOICE.statement }] });
    expect(results.get(ref('D-store'))).toEqual({ kind: 'decision', reference: ref('D-store'), batchId: 'batch-units', level: 'settled-under' });
    expect(results.has(ref('DR-1'))).toBe(false);
    expect(contractRowsOf(store)).toEqual({ units: written.units.length, links: written.links.length,
      states: written.states.length, results: written.results.length });
    expect(written.results.length).toBeGreaterThanOrEqual(4);
    expect(await rebuildDesignUnits(store, STREAM)).toEqual(written);
  });

  /** A claim that reports a failure leaves its task unresolved, with the status of its claim, and the requirement of the task unresolved. */
  it('Settle_ClaimThatReportsAFailure_LeavesTheTaskUnresolved', async () => {
    const receipt = receiptOf(await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-failed',
      claims: [passingClaim(), { taskId: SECOND_TASK, status: 'failed', reason: 'the migration is not merged', fields: {}, evidence: [] }] }));
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    const rows = store.readDesignUnits(STREAM);
    const newest = (reference: string) => rows.states.filter(state => state.reference === reference).at(-1)?.state;
    expect(newest(ref(SECOND_TASK))).toBe('unresolved');
    expect(newest(ref('task-verify'))).toBe('settled');
    expect(newest(ref('DR-1'))).toBe('unresolved');
    const second = rows.results.map(row => JSON.parse(row.result) as Record<string, unknown>).find(result => result.reference === ref(SECOND_TASK));
    expect(second?.status).toBe('failed');
    expect(await rebuildDesignUnits(store, STREAM)).toEqual(rows);
  });

  /**
   * Evidence of a kind that the capsule does not admit refuses the batch, so it verifies nothing.
   * The kind of the evidence is a task id, so the finding has that task as its subject. The other task has a clean claim.
   * The commit changes no state and writes no result, and a rebuild gives the same rows.
   */
  it('Settle_RejectedBatch_ChangesNoUnit_AndARebuildGivesTheSameRows', async () => {
    const before = store.readDesignUnits(STREAM);
    const receipt = receiptOf(await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-refused',
      claims: [{ ...passingClaim(), evidence: [{ kind: SECOND_TASK, ref: 'run-1' }] }, secondClaim()] }));
    expect(receipt.outcome).toBe('rejected');
    expect(receipt.findings.map(finding => [finding.kind, finding.subject])).toEqual([['inadmissible-evidence', SECOND_TASK]]);
    const rows = store.readDesignUnits(STREAM);
    expect(rows.states).toEqual(before.states);
    expect(rows.results).toEqual([]);
    expect(await rebuildDesignUnits(store, STREAM)).toEqual(rows);
  });

  /**
   * A typed plan with a choice whose statement is white space only is refused as invalid input before any effect.
   * The same batch with a real statement then settles, and its fold writes the result.
   */
  it('Settle_TypedPlanWithABlankStatement_IsRefused_AndTheSameBatchThenSettles', async () => {
    const tail = (await store.query(STREAM)).length;
    const blank = await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-blank',
      claims: [{ ...passingClaim(), rationale: [{ ...CHOICE, statement: ' ' }] }, secondClaim()] });
    expect(blank.success).toBe(false);
    expect(blank.error?.code).toBe('INVALID_INPUT');
    expect(blank.error?.message).toContain('statement must be text of 1 to 280 characters, not only white space');
    expect(await store.query(STREAM)).toHaveLength(tail);
    const receipt = receiptOf(await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-blank',
      claims: [{ ...passingClaim(), rationale: [CHOICE] }, secondClaim()] }));
    expect(receipt.outcome).toBe('accepted-with-rationale');
    expect(store.readDesignUnits(STREAM).results.some(row => row.reference === ref('D-parser'))).toBe(true);
  });

  /**
   * An older prepared row whose bundle custody no longer holds does not stop the backfill of a stream with no fold position.
   * The settlement still commits its receipt. The store keeps each unit that the backfill can read and marks the stream incomplete.
   */
  it('Settle_OlderPreparedRowWithMissingCustody_Commits_AndMarksTheStreamIncomplete', async () => {
    const [older] = await store.query(STREAM, { type: 'workflow.prepared' });
    await deleteBlob(await olderPreparedDigest());
    store.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    const receipt = receiptOf(await settle(acceptedBatch('batch-units')));
    expect(receipt.outcome).toBe('settled');
    expect(await store.query(STREAM, { type: 'execution.settled' })).toHaveLength(1);
    const fold = readDesignUnitFold(store, STREAM);
    expect(fold).toMatchObject({ complete: false, capsuleVersion: WorkflowPreparedData.parse(older?.data).capsuleVersion });
    expect(fold?.reason).toContain('content not found');
    const rows = store.readDesignUnits(STREAM);
    expect(rows.units.length).toBeGreaterThan(0);
    expect(rows.states.some(state => state.sequence === older?.sequence)).toBe(false);
  });

  /**
   * The backfill alone reads the bundle of an older settlement from the store of the call.
   * A custody error there marks the stream incomplete, and the new settlement commits.
   */
  it('Settle_OlderSettlementWithMissingCustody_Commits_AndMarksTheStreamIncomplete', async () => {
    const older = receiptOf(await settle(acceptedBatch('batch-older')));
    store.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    const bundles = failingFor(digestOf(older), new ContentAddressedStoreError('CONTENT_NOT_FOUND', 'the blob is gone'));
    const receipt = receiptOf(await runWithDispatchContext(correlation(), () =>
      handleSettle(acceptedBatch('batch-newer'), stateDir, wiring(), { execute: executeDeps(), bundleStore: bundles })));
    expect(receipt.capsule.batchId).toBe('batch-newer');
    expect(await store.query(STREAM, { type: 'execution.settled' })).toHaveLength(2);
    const fold = readDesignUnitFold(store, STREAM);
    expect(fold).toMatchObject({ complete: false, capsuleVersion: VERSION });
    expect(fold?.reason).toContain('the blob is gone');
    expect(store.readDesignUnits(STREAM).units.length).toBeGreaterThan(0);
  });

  /** An error of the backfill that is not an error of custody is not caught, so the settlement does not commit. */
  it('Settle_BackfillErrorThatIsNotACustodyError_IsRethrown', async () => {
    const older = receiptOf(await settle(acceptedBatch('batch-older')));
    store.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    const bundles = failingFor(digestOf(older), new Error('the disk failed'));
    await expect(runWithDispatchContext(correlation(), () =>
      handleSettle(acceptedBatch('batch-newer'), stateDir, wiring(), { execute: executeDeps(), bundleStore: bundles }))).rejects.toThrow('the disk failed');
    expect(await store.query(STREAM, { type: 'execution.settled' })).toHaveLength(1);
    expect(store.readDesignUnits(STREAM)).toEqual(EMPTY_DESIGN_UNIT_ROWS);
  });

  /**
   * An older settlement bundle that custody holds but that does not parse does not stop the backfill.
   * The new settlement commits, and the stream is marked incomplete with the reason.
   */
  it('Settle_OlderSettlementBundleThatDoesNotParse_Commits_AndMarksTheStreamIncomplete', async () => {
    const older = receiptOf(await settle(acceptedBatch('batch-older')));
    store.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    const { bundles } = servingFor(digestOf(older), Buffer.from(JSON.stringify({ capsule: {} })));
    const receipt = receiptOf(await runWithDispatchContext(correlation(), () =>
      handleSettle(acceptedBatch('batch-newer'), stateDir, wiring(), { execute: executeDeps(), bundleStore: bundles })));
    expect(receipt.capsule.batchId).toBe('batch-newer');
    const fold = readDesignUnitFold(store, STREAM);
    expect(fold).toMatchObject({ complete: false, capsuleVersion: VERSION });
    expect(fold?.reason).toContain('The settlement bundle does not parse');
    expect(store.readDesignUnits(STREAM).units.length).toBeGreaterThan(0);
  });

  /**
   * A missing settlement bundle stops neither the backfill nor the fold of a later settlement row that the backfill can read.
   * The backfill moves the position to the tail and marks the stream incomplete, so no later call takes the store as complete.
   * A later settle then reads no custody of an older settlement.
   */
  it('Backfill_MissingSettlementBundle_FoldsEachReadableRow_AndALaterSettleReadsNoOlderCustody', async () => {
    const older = receiptOf(await settle(acceptedBatch('batch-older')));
    const newer = receiptOf(await settle(acceptedBatch('batch-newer')));
    store.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    const { bundles, reads } = servingFor(digestOf(older), Buffer.from('not json'));

    await backfillDesignUnits(store, STREAM, bundles);
    const fold = readDesignUnitFold(store, STREAM);
    expect(fold).toMatchObject({ complete: false, capsuleVersion: VERSION, sequence: (await store.query(STREAM)).at(-1)?.sequence });
    expect(fold?.reason).toContain('Settlement custody bytes are missing or invalid');
    expect(resultBatches()).toEqual(['batch-newer']);

    reads.length = 0;
    const third = receiptOf(await runWithDispatchContext(correlation(), () =>
      handleSettle(acceptedBatch('batch-third'), stateDir, wiring(), { execute: executeDeps(), bundleStore: bundles })));
    expect(third.capsule.batchId).toBe('batch-third');
    expect(reads).not.toContain(digestOf(older));
    expect(reads).not.toContain(digestOf(newer));
    expect(readDesignUnitFold(store, STREAM)).toMatchObject({ complete: false, sequence: (await store.query(STREAM)).at(-1)?.sequence });
    expect(resultBatches()).toEqual(['batch-newer', 'batch-third']);
  });

  /** An explicit rebuild names the settlement record whose custody is missing, and it writes nothing, so no unit is dropped. */
  it('Rebuild_MissingSettlementBundle_NamesTheRecord_AndWritesNothing', async () => {
    const older = receiptOf(await settle(acceptedBatch('batch-older')));
    const settledRow = (await store.query(STREAM, { type: 'execution.settled' })).at(-1);
    const stored = store.readDesignUnits(STREAM);
    const position = readDesignUnitFold(store, STREAM);
    const bundles = failingFor(digestOf(older), new ContentAddressedStoreError('CONTENT_NOT_FOUND', 'the blob is gone'));

    const error = await rebuildDesignUnits(store, STREAM, bundles).then(() => undefined, (caught: unknown) => caught);
    if (!(error instanceof DesignUnitFoldError)) throw new Error('The rebuild did not throw a fold error.');
    expect(error.issues.map(issue => [issue.sequence, issue.capsuleVersion])).toEqual([[settledRow?.sequence, VERSION]]);
    expect(error.message).toContain('the blob is gone');
    expect(store.readDesignUnits(STREAM)).toEqual(stored);
    expect(readDesignUnitFold(store, STREAM)).toEqual(position);
  });

  /** A missing settlement bundle of one stream marks only that stream, and the backfill still folds the next stream. */
  it('BackfillOf_MissingSettlementBundleOfOneStream_FoldsTheNextStream', async () => {
    const other = 'other-flow';
    const prepared = (await store.query(STREAM, { type: 'workflow.prepared' })).at(-1);
    await store.append(other, { type: 'workflow.prepared', data: prepared?.data });
    const older = receiptOf(await settle(acceptedBatch('batch-older')));
    store.replaceDesignUnits(STREAM, EMPTY_DESIGN_UNIT_ROWS);
    const bundles = failingFor(digestOf(older), new ContentAddressedStoreError('CONTENT_NOT_FOUND', 'the blob is gone'));

    await backfillDesignUnitsOf(store, [STREAM, other], bundles);
    expect(readDesignUnitFold(store, STREAM)).toMatchObject({ complete: false, capsuleVersion: VERSION });
    expect(readDesignUnitFold(store, other)).toEqual({ sequence: (await store.query(other)).at(-1)?.sequence, complete: true });
    expect(store.readDesignUnits(other).units.map(unit => unit.reference)).toContain(`${other}#task-verify@1`);
  });

  /**
   * After a settle, the stored fold position is at the tail of the stream. A backfill then compares the two and does not query the ledger.
   * A new row moves the tail, and the next backfill queries the ledger and moves the position.
   */
  it('Backfill_PositionAtTheTail_DoesNotQueryTheLedger', async () => {
    receiptOf(await settle(acceptedBatch('batch-tail')));
    const tail = (await store.query(STREAM)).at(-1)?.sequence;
    expect(readDesignUnitFold(store, STREAM)?.sequence).toBe(tail);
    const query = vi.spyOn(store, 'query');
    await backfillDesignUnits(store, STREAM);
    expect(query).not.toHaveBeenCalled();
    const added = await store.append(STREAM, { type: 'state.patched', data: { patch: {} } });
    await backfillDesignUnits(store, STREAM);
    expect(query).toHaveBeenCalledTimes(1);
    expect(readDesignUnitFold(store, STREAM)?.sequence).toBe(added.sequence);
    query.mockRestore();
  });

  /**
   * A later workflow superseded `task-verify` before the settle time. Settle accepts the task but writes no settled row for it.
   * Its states stay approved and superseded, and a rebuild of the earlier stream gives the same rows.
   */
  it('Settle_TaskThatALaterWorkflowSuperseded_WritesNoSettledState_AndARebuildAgrees', async () => {
    await prepareLater('2026-10-01T00:00:00.000Z');
    const receipt = receiptOf(await settle(acceptedBatch('batch-superseded')));
    expect(receipt.acceptedTasks).toContain('task-verify');
    const written = store.readDesignUnits(STREAM);
    expect(written.states.filter(state => state.reference === ref('task-verify')).map(state => state.eventType))
      .not.toContain('execution.settled');
    expect(readDesignUnit(store, `${STREAM}#task-verify`)?.states.map(state => [state.state, state.trigger.streamId]))
      .toEqual([['approved', STREAM], ['superseded', LATER]]);
    expect(written.states.filter(state => state.reference === ref(SECOND_TASK)).at(-1)?.state).toBe('settled');
    expect(await rebuildDesignUnits(store, STREAM)).toEqual(written);
  });

  /**
   * A later workflow superseded `task-verify` with a row whose time is after the settle time.
   * The terminal test reads only rows at or before the settlement row, so settle writes the settled row, and a rebuild agrees.
   */
  it('Settle_TaskSupersededOnlyAfterTheSettleTime_WritesTheSettledState_AndARebuildAgrees', async () => {
    await prepareLater('2099-01-01T00:00:00.000Z');
    const settledAt = new Date().toISOString();
    expect(settledAt < '2099-01-01T00:00:00.000Z').toBe(true);
    receiptOf(await settle(acceptedBatch('batch-before')));
    const written = store.readDesignUnits(STREAM);
    expect(written.states.filter(state => state.reference === ref('task-verify')).map(state => [state.state, state.eventType]))
      .toEqual([['approved', 'workflow.prepared'], ['settled', 'execution.settled']]);
    expect(readDesignUnit(store, `${STREAM}#task-verify`)?.states.map(state => [state.state, state.trigger.streamId]))
      .toEqual([['approved', STREAM], ['settled', STREAM], ['superseded', LATER]]);
    expect(await rebuildDesignUnits(store, STREAM)).toEqual(written);
  });

  /** The current read of the files of a task and the history read of a decision return the state and the result that settle wrote. */
  it('CurrentAndHistory_ReturnTheStateAndTheResult', async () => {
    receiptOf(await settle({ featureId: STREAM, capsuleVersion: VERSION, batchId: 'batch-reads',
      claims: [{ ...passingClaim(), rationale: [CHOICE] }, secondClaim()] }));
    const current = await read({ current: true, path: 'task-verify.ts', budget: 14000 });
    const units = current.units as { reference: string; state: { state: string } | null; result: Record<string, unknown> | null }[];
    const task = units.find(unit => unit.reference === ref('task-verify'));
    expect(task?.state?.state).toBe('settled');
    expect(task?.result).toMatchObject({ kind: 'task', batchId: 'batch-reads', choices: [{ decision: ref('D-parser') }] });
    expect(units.find(unit => unit.reference === ref('D-parser'))?.result).toMatchObject({ level: 'chosen' });
    const history = await read({ history: `${STREAM}#D-parser` });
    const [version] = history.versions as { changes: { state: string; trigger: { eventType: string } }[];
      result: Record<string, unknown> | null; results: { result: Record<string, unknown>; trigger: { eventType: string } }[] }[];
    expect(version?.changes.map(change => [change.state, change.trigger.eventType])).toEqual([
      ['approved', 'workflow.prepared'], ['settled', 'execution.settled'],
    ]);
    expect(version?.result).toMatchObject({ level: 'chosen', batchId: 'batch-reads' });
    expect(version?.results.map(entry => [entry.result.level, entry.trigger.eventType])).toEqual([['chosen', 'execution.settled']]);
    const stateOnly = await read({ history: `${STREAM}#D-parser`, parts: ['state'] });
    expect((stateOnly.versions as Record<string, unknown>[])[0]).not.toHaveProperty('results');
  });
});
