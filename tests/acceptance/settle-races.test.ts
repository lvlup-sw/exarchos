/**
 * The races of `settle` through the real dispatcher.
 *
 * Each call goes through `dispatch` with a real caller identity and capability resolver. A one-shot spy on
 * `decideOnce` of the real appender acts before the first settle commit, and it lets each segment commit through.
 * A wrapper of the live static-analysis leaf acts while the segment of one task runs, before its completion leaf.
 *
 * The tasks are low-risk and off the boundary. Thus the ladder runs the production static-analysis gate on a real
 * project, and policy skips the other gates. Each task has its own linked worktree of one real repository.
 * The cases turn telemetry off.
 *
 * @oracle-sources: ../../src/verbs/settle/handler.ts, the rows of the real event store after each dispatched call, worked out by hand in each case
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deriveLocalOperatorIdentity } from '../../src/dispatch/caller-identity.js';
import { dispatch, type DispatchContext } from '../../src/dispatch/core/dispatch.js';
import {
  CapsuleRecompiledData,
  DesignRevisedData,
  DeviationDecidedData,
  ExecutionSettledData,
} from '../../src/events/schemas.js';
import { EventStore } from '../../src/events/store.js';
import type { ToolResult } from '../../src/format.js';
import { ACTION_HANDLERS } from '../../src/verbs/composite.js';
import type { SettlementReceipt } from '../../src/verbs/settle/types.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt } from '../../tools/test-helpers/trusted-context.js';
import { approvedPlanIntent, task } from '../helpers/capsule/prepared-authority.js';
import { scopedRepository, type ScopedRepository } from '../helpers/scoped-repository.js';

vi.mock('../../src/registry.js', async (importOriginal) =>
  (await import('../helpers/internal-step-registry.js')).withInternalStepRegistry(await importOriginal()));

const STREAM = 'feat-settle-races-acceptance';
const TASK_A = 'task-a';
const TASK_B = 'task-b';
const TASK_C = 'task-c';
/** Real npm scripts: the cheapest processes that exit 0. */
const OK = 'node -e ""';
/** The branch that each task forks from. `prepare` freezes it in the capsule. */
const INTEGRATION_BRANCH = 'feature/settle-races';
/** The material deviation of the held batch. The compiled envelope lists its kind as material. */
const MATERIAL_KIND = 'invalidated-assumption';

let stateDir: string;
let eventStore: EventStore;
/**
 * A real repository whose integration branch holds a Node project that the production static-analysis gate passes.
 * Each task gets its own linked worktree of it.
 */
let repository: ScopedRepository;
const scratchDirs: string[] = [];

/** The Node project of the integration branch. Each script exits 0, so the gate passes. */
const GREEN_PROJECT = {
  '.gitignore': '/approved-fixture-plan.md\n',
  'package.json': JSON.stringify({
    name: 'settle-races-fixture',
    version: '1.0.0',
    private: true,
    scripts: { lint: OK, typecheck: OK, 'test:run': OK },
  }),
};

/** One task of the plan, as the planner stamps it: low risk and off the boundary. */
interface PlannedTask {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly blockedBy: readonly string[];
  readonly riskTier: 'low';
  readonly boundaryTouching: boolean;
}

function plannedTask(id: string): PlannedTask {
  return { id, title: `the work of ${id}`, status: 'pending', blockedBy: [], riskTier: 'low', boundaryTouching: false };
}

beforeEach(async () => {
  stateDir = makeTempDir('settle-races-acceptance-');
  eventStore = new EventStore(stateDir);
  await eventStore.initialize();
  repository = await scopedRepository({ integrationBranch: INTEGRATION_BRANCH, files: GREEN_PROJECT });
  scratchDirs.push(repository.root);
});

afterEach(async () => {
  vi.restoreAllMocks();
  eventStore.close();
  await rmrfAsync(stateDir);
  for (const dir of scratchDirs.splice(0)) await rmrfAsync(dir);
});

/** The dispatch context of an agent, with telemetry off, so each case reads only the rows of the calls under test. */
function callerContext(): DispatchContext {
  return {
    stateDir,
    eventStore,
    enableTelemetry: false,
    callerIdentity: deriveLocalOperatorIdentity(stateDir),
    capabilityResolver: createInMemoryResolver(['fs:read', 'fs:write', 'mcp:exarchos', 'shell:exec']),
  };
}

function call(tool: string, args: Record<string, unknown>): Promise<ToolResult> {
  return dispatch(tool, args, callerContext());
}

/**
 * Seeds a feature workflow in `delegate` with its ready tasks. The events that the projection folds and the
 * from the ledger. A later plan adds one patch row.
 */
async function seedDelegatingFeature(taskIds: readonly string[]): Promise<void> {
  const tasks = taskIds.map(plannedTask);
  await seedActivePhaseAttempt(eventStore, STREAM);
  await eventStore.append(STREAM, { type: 'workflow.transition', data: { from: 'plan-review', to: 'delegate' } });
  await eventStore.append(STREAM, {
    type: 'state.patched',
    data: { patch: { 'synthesis.integrationBranch': INTEGRATION_BRANCH, tasks } },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** What a case reads from the receipt of `prepare`: the version, the compiled tasks and the recompile. */
interface PreparedFacts {
  readonly capsuleVersion: number;
  readonly tasks: readonly unknown[];
  readonly recompile: unknown;
}

/** Runs `prepare` and reads its receipt. */
async function prepare(taskIds: readonly string[]): Promise<PreparedFacts> {
  const intent = await approvedPlanIntent(repository.checkout, taskIds.map(id => task(id)), INTEGRATION_BRANCH);
  const prepared = await call('exarchos_orchestrate', { action: 'prepare', featureId: STREAM, repoRoot: repository.checkout, intent });
  expect(prepared.success, JSON.stringify(prepared)).toBe(true);
  const data = prepared.data;
  const capsule = isRecord(data) ? data.capsule : undefined;
  const graph = isRecord(capsule) ? capsule.graph : undefined;
  const tasks = isRecord(graph) && Array.isArray(graph.tasks) ? graph.tasks : [];
  if (!isRecord(data) || typeof data.capsuleVersion !== 'number') throw new Error(`prepare returned no receipt: ${JSON.stringify(prepared)}`);
  return {
    capsuleVersion: data.capsuleVersion,
    tasks: tasks.map((task) => (isRecord(task) ? task.taskId : undefined)),
    recompile: data.recompile,
  };
}

function isReceipt(value: unknown): value is SettlementReceipt {
  return (
    isRecord(value) &&
    typeof value.operationId === 'string' &&
    typeof value.outcome === 'string' &&
    Array.isArray(value.acceptedTasks)
  );
}

/** Runs one `settle` call and reads its receipt. */
async function settle(args: Record<string, unknown>): Promise<SettlementReceipt> {
  const result = await call('exarchos_orchestrate', { action: 'settle', featureId: STREAM, ...args });
  expect(result.success, JSON.stringify(result)).toBe(true);
  if (!isReceipt(result.data)) throw new Error(`settle returned no receipt: ${JSON.stringify(result)}`);
  return result.data;
}

/** A claim that its task is complete, with the linked worktree of the task. */
async function completedClaim(taskId: string): Promise<Record<string, unknown>> {
  return { taskId, fields: { worktreePath: await repository.worktreeFor(taskId) }, evidence: [] };
}

/** A claim that its task waits for a change outside the task. */
function blockedClaim(taskId: string): Record<string, unknown> {
  return { taskId, status: 'blocked', reason: 'waits on a review' };
}

/** Holds a batch on a capsule. Its blocked claim runs no segment, and its material deviation names one task. */
async function holdTheDeviation(capsuleVersion: number, claimed: string, named: string): Promise<SettlementReceipt> {
  const held = await settle({
    capsuleVersion,
    batchId: 'batch-held',
    claims: [blockedClaim(claimed)],
    deviations: [{ deviationKind: MATERIAL_KIND, statement: 'the endpoint reads a cache that the design did not name', affectedTasks: [named] }],
  });
  expect(held.outcome).toBe('deviation-pending');
  return held;
}

/** The decision round of the held batch, which accepts each pending deviation. */
async function decideTheDeviation(capsuleVersion: number, held: SettlementReceipt): Promise<SettlementReceipt> {
  return settle({
    capsuleVersion,
    batchId: 'batch-held',
    decisions: (held.pendingDeviations ?? []).map(({ deviationId }) => ({
      deviationId,
      decision: 'accepted',
      actor: 'human:reviewer',
      rationale: 'the design did not name the cache, and the change is sound',
    })),
  });
}

async function land(...tasks: string[]): Promise<void> {
  for (const id of tasks) await repository.worktreeFor(id, { [`${id}.ts`]: 'export {};' });
  for (const id of tasks) await repository.land(id);
}

/** The operation of each settle commit that the spy saw, in order. */
interface SettleCommits {
  readonly operations: string[];
}

/**
 * A one-shot spy on `decideOnce` of the real appender. Before the first settle commit it runs `race`. A segment
 * commit has an operation id that starts with `settle-task:`, so the spy lets it through and does not record it.
 */
function raceTheFirstSettleCommit(race: () => Promise<void>): SettleCommits {
  const appender = eventStore.getAppender();
  const commit = appender.decideOnce.bind(appender);
  const operations: string[] = [];
  vi.spyOn(appender, 'decideOnce').mockImplementation(async (operationId, requestDigest, closure) => {
    if (operationId.startsWith('settle:')) {
      operations.push(operationId);
      if (operations.length === 1) await race();
    }
    return commit(operationId, requestDigest, closure);
  });
  return { operations };
}

/**
 * A wrapper of the live static-analysis leaf. While the segment of `taskId` runs, it runs `race` once before the gate.
 * The dispatcher reads the leaf from the live table when the segment reaches it.
 */
function raceTheGateOf(taskId: string, race: () => Promise<void>): void {
  const live = ACTION_HANDLERS.check_static_analysis;
  if (live === undefined) throw new Error('the orchestrate table has no check_static_analysis');
  let acted = false;
  vi.spyOn(ACTION_HANDLERS, 'check_static_analysis').mockImplementation(async (args, leafStateDir, leafCtx) => {
    if (!acted && args.taskId === taskId) {
      acted = true;
      await race();
    }
    return live(args, leafStateDir, leafCtx);
  });
}

/** The task of each completion row of the stream, in commit order. */
async function completionRows(): Promise<unknown[]> {
  return (await eventStore.query(STREAM, { type: 'task.completed' })).map((row) => (isRecord(row.data) ? row.data.taskId : undefined));
}

/** The batch, the outcome and the round of each settlement record, in commit order. */
async function settlementRows(): Promise<unknown[][]> {
  return (await eventStore.query(STREAM, { type: 'execution.settled' })).map((row) => {
    const record = ExecutionSettledData.parse(row.data);
    return [record.batchId, record.outcome, record.round ?? 0];
  });
}

/** Each finding of a receipt as its kind and its subject. */
function findingsOf(receipt: SettlementReceipt): string[][] {
  return receipt.findings.map((finding) => [finding.kind, finding.subject]);
}

describe('settle races, through the dispatcher', () => {
  it('SettleRaces_BareCompletionDuringCommit_GivesNoStanding', async () => {
    await seedDelegatingFeature([TASK_A, TASK_B, TASK_C]);
    const { capsuleVersion } = await prepare([TASK_A, TASK_B, TASK_C]);
    await land(TASK_A, TASK_B);
    const commits = raceTheFirstSettleCommit(async () => {
      await eventStore.append(STREAM, { type: 'task.completed', data: { taskId: TASK_C } });
    });

    const receipt = await settle({ capsuleVersion, batchId: 'batch-1', claims: [await completedClaim(TASK_A), await completedClaim(TASK_B)] });
    expect(commits.operations).toContain(receipt.operationId);
    expect(receipt).toMatchObject({ outcome: 'settled', acceptedTasks: [TASK_A, TASK_B],
      phaseMove: { kind: 'not-decided', reason: 'outcome-does-not-move' } });
    expect(receipt.verification?.map(trace => [trace.taskId, trace.outcome])).toEqual([[TASK_A, 'verified'], [TASK_B, 'verified']]);
    expect(await settlementRows()).toEqual([['batch-1', 'settled', 0]]);
    expect(await completionRows()).toEqual([TASK_A, TASK_B, TASK_C]);
  });

  it('SettleRaces_DurableCompletionDuringDecision_PreventsRevision', async () => {
    await seedDelegatingFeature([TASK_A, TASK_B]);
    const { capsuleVersion } = await prepare([TASK_A, TASK_B]);
    const held = await holdTheDeviation(capsuleVersion, TASK_B, TASK_B);
    await land(TASK_A, TASK_B);
    const finished: SettlementReceipt[] = [];
    const commits = raceTheFirstSettleCommit(async () => {
      finished.push(await settle({
        capsuleVersion, batchId: 'batch-second', claims: [await completedClaim(TASK_A), await completedClaim(TASK_B)],
      }));
    });

    const decided = await decideTheDeviation(capsuleVersion, held);

    expect(finished.map((receipt) => [receipt.outcome, receipt.acceptedTasks])).toEqual([['settled', [TASK_A, TASK_B]]]);
    expect(commits.operations).toEqual([decided.operationId, finished[0]?.operationId, decided.operationId]);
    expect(decided.outcome).toBe('rejected');
    expect(decided.round).toBe(1);
    expect(findingsOf(decided)).toContainEqual(['deviation-names-finished-task', TASK_B]);
    expect(decided).not.toHaveProperty('designRevision');
    expect(await eventStore.query(STREAM, { type: 'design.revised' })).toEqual([]);
    const decisions = (await eventStore.query(STREAM, { type: 'deviation.decided' })).map((row) => DeviationDecidedData.parse(row.data));
    expect(decisions.map((row) => [row.batchId, row.decision])).toEqual([['batch-held', 'accepted']]);
    expect(await settlementRows()).toEqual([
      ['batch-held', 'deviation-pending', 0],
      ['batch-second', 'settled', 0],
      ['batch-held', 'rejected', 1],
    ]);
    expect(await completionRows()).toEqual([TASK_A, TASK_B]);
  });

  it('SettleRaces_RevisionDuringVerification_RequiresTypedContinuation', async () => {
    await seedDelegatingFeature([TASK_A, TASK_B]);
    const first = await prepare([TASK_A, TASK_B]);
    const held = await holdTheDeviation(first.capsuleVersion, TASK_B, TASK_B);
    await land(TASK_A, TASK_B);
    const decided: SettlementReceipt[] = [];
    raceTheGateOf(TASK_B, async () => {
      decided.push(await decideTheDeviation(first.capsuleVersion, held));
    });

    const stale = await call('exarchos_orchestrate', {
      action: 'settle', featureId: STREAM, capsuleVersion: first.capsuleVersion, batchId: 'batch-racing',
      claims: [await completedClaim(TASK_A), await completedClaim(TASK_B)],
    });

    expect(decided.map((receipt) => receipt.designRevision?.nextDesignVersion)).toEqual([2]);
    const revisions = (await eventStore.query(STREAM, { type: 'design.revised' })).map((row) => DesignRevisedData.parse(row.data));
    expect(revisions.map((row) => [row.batchId, row.affectedTasks])).toEqual([['batch-held', [TASK_B]]]);
    expect(stale.success ? stale.data : stale.error).toMatchObject(stale.success
      ? { outcome: 'recompile-required' } : { code: 'SEGMENT_INPUT_REFUSED' });
    const racingRows = await settlementRows();
    expect(racingRows).not.toContainEqual(['batch-racing', 'settled', 0]);

    const continuation = await prepare([TASK_A, TASK_B]);
    expect(continuation.tasks).toEqual([TASK_A, TASK_B]);
    expect(continuation.recompile).toMatchObject({ priorCapsuleVersion: first.capsuleVersion, invalidatedTasks: [TASK_B] });
    const recompiles = (await eventStore.query(STREAM, { type: 'capsule.recompiled' })).map((row) => CapsuleRecompiledData.parse(row.data));
    expect(recompiles.map((row) => row.capsuleVersion)).toEqual([continuation.capsuleVersion]);

    const settled = await settle({
      capsuleVersion: continuation.capsuleVersion, batchId: 'batch-continuation',
      claims: [await completedClaim(TASK_A), await completedClaim(TASK_B)],
    });
    expect(settled).toMatchObject({ outcome: 'settled', acceptedTasks: expect.arrayContaining([TASK_B]) });
    expect((await settlementRows()).at(-1)).toEqual(['batch-continuation', 'settled', 0]);
  });
});
