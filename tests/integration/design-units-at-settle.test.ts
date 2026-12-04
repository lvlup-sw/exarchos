/**
 * Settle folds each batch into the states and the results of the design units in its commit, and a rebuild gives the same rows.
 * The current and history reads of `remit design` then return the state and the result of each unit.
 * @oracle-sources: ../../src/projections/views/design-units/settled.ts, a real settle commit over a prepared capsule with a typed plan
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RemitCapsuleV1 } from '../../src/contract/capsule/remit-capsule.js';
import type { ToolResult } from '../../src/format.js';
import { handleDesign } from '../../src/projections/views/design-units/read.js';
import { rebuildDesignUnits } from '../../src/projections/views/design-units/store.js';
import type { DesignDecision } from '../../src/workflow/design-record/schema.js';
import {
  STREAM,
  bundleOf,
  capsuleWithTask,
  closeStore,
  openSeededStore,
  passingClaim,
  receiptOf,
  seedPassingStaticAnalysis,
  seedPrepared,
  settle,
  store,
  wiring,
  withBuiltInDelegatedDecisions,
  worktreeOf,
} from '../helpers/capsule/settle-handler-fixture.js';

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

beforeEach(async () => {
  await openSeededStore();
  await seedPrepared(unitCapsule(), [], DECISIONS);
  await seedPassingStaticAnalysis(SECOND_TASK);
});

afterEach(closeStore);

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
