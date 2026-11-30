// @oracle-sources: real Git coordinates and ledger rows from a bulk settlement, independent ledger rows from separate settlement operations
/**
 * An approved task can settle in a batch or on its own. Both paths must verify the same
 * immutable Git coordinates, record the same leaf facts, and advance the workflow once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { baseValidCapsule } from '../../../../src/contract/capsule/exarchos-capsule-fixtures.js';
import { deriveMcpCallerIdentity, snapshotCallerAuthorization } from '../../../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { mintDispatchContext, runWithDispatchContext } from '../../../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../../../src/events/store.js';
import { foldWorkflowState } from '../../../../src/projections/guard-input/fold.js';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import { INTENT_EXECUTED_EVENT, productionExecuteDeps } from '../../../../src/verbs/execute/executor.js';
import { commitPreparedCapsule } from '../../../../src/verbs/prepare/prepared-record.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import { createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import { makeTempDir, rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt } from '../../../../tools/test-helpers/trusted-context.js';
import { task } from '../../../helpers/capsule/prepared-authority.js';
import { settlementFixture } from '../../../helpers/capsule/settlement-fixture.js';
import { settlementRepository } from '../../../helpers/capsule/settlement-repository.js';
import { scopeOfCheckout } from '../../../helpers/scoped-capsule.js';
import { nodeTestProfile } from '../../../helpers/verification-profile.js';

vi.mock('../../../../src/verbs/verification/check-executor.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/verbs/verification/check-executor.js')>(),
  runApprovedCheck: (await import('../../../helpers/verification/check-executor.js'))
    .fakeExecutor(() => ({ exitCode: 0, stdout: '', stderr: '' })).executor,
}));

const STREAM = 'feat-settlement-parity';
const TASK_IDS = ['task-one', 'task-two'] as const;
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'mcp:exarchos', 'admission:issue-gate-evidence'];

let repository: Awaited<ReturnType<typeof settlementRepository>>;
const stores: DispatchContext[] = [];

function trusted<T>(run: () => T): T {
  const identity = deriveMcpCallerIdentity({ sessionId: 'settlement-parity' });
  return runWithDispatchContext(mintDispatchContext(undefined,
    snapshotCallerAuthorization(identity, createInMemoryResolver(CAPABILITIES))), run);
}

async function prepare(): Promise<DispatchContext> {
  const stateDir = makeTempDir('settlement-parity-');
  const eventStore = new EventStore(stateDir);
  const ctx: DispatchContext = { stateDir, eventStore, enableTelemetry: false };
  stores.push(ctx);
  await eventStore.initialize();
  await seedActivePhaseAttempt(eventStore, STREAM, { repoRoot: repository.checkout });
  await eventStore.append(STREAM, { type: 'workflow.transition', data: { from: 'plan-review', to: 'delegate' } });
  const base = baseValidCapsule();
  const fixture = settlementFixture({
    capsule: {
      ...base,
      identity: { ...base.identity, workflowId: STREAM },
      settlementContract: { ...base.settlementContract, requiredResults: [...TASK_IDS] },
    },
    scope: await scopeOfCheckout(repository.checkout),
    baseCommit: repository.baseCommit,
    baseRef: repository.integrationBranch,
    profile: nodeTestProfile(),
    tasks: TASK_IDS.map((id) => task(id, { riskTier: 'medium', boundaryTouching: true })),
  });
  await trusted(() => commitPreparedCapsule(ctx, {
    streamId: STREAM,
    operationId: 'prepare:parity',
    requestDigest: 'parity',
    workflowType: fixture.definition.name,
    capsule: fixture.capsule,
    definition: fixture.definition,
    plan: { digest: fixture.planDigest, designRecord: fixture.designRecord },
    announce: TASK_IDS.map((taskId) => ({ taskId, title: taskId })),
  }));
  return ctx;
}

async function settle(ctx: DispatchContext, batchId: string, taskIds: readonly string[]) {
  const result = await trusted(() => handleSettle({
    featureId: STREAM,
    capsuleVersion: baseValidCapsule().identity.capsuleVersion,
    batchId,
    claims: taskIds.map((taskId) => ({ taskId, fields: { worktreePath: repository.treeOf(taskId) }, evidence: [] })),
  }, ctx.stateDir, ctx, { execute: productionExecuteDeps(ACTION_HANDLERS, 'exarchos_orchestrate') }));
  expect(result.success, JSON.stringify(result)).toBe(true);
  expect(result.data).toMatchObject({ outcome: 'settled', acceptedTasks: taskIds });
}

async function compareBatches() {
  const bulk = await prepare();
  const separate = await prepare();
  await settle(bulk, 'both', TASK_IDS);
  for (const id of TASK_IDS) await settle(separate, id, [id]);
  return Promise.all([bulk, separate].map((ctx) => ctx.eventStore.query(STREAM)));
}

beforeEach(async () => {
  repository = await settlementRepository('feature/settlement-parity');
  for (const id of TASK_IDS) await repository.addTask(id);
});

afterEach(async () => {
  for (const ctx of stores.splice(0)) {
    ctx.eventStore.close();
    await rmrfAsync(ctx.stateDir);
  }
  await rmrfAsync(repository.root);
});

describe('settlement composition parity', () => {
  it('SettlementParity_BulkAndIndividualBatches_RecordTheSameChecksAndCompletions', async () => {
    const [bulk = [], separate = []] = await compareBatches();
    const gateFacts = (rows: typeof bulk) => rows.filter((row) => row.type === 'gate.executed').map(({ data }) => {
      const details = data?.details as Record<string, unknown> | undefined;
      return [data?.gateName, data?.passed, details?.taskId, details?.treeCommit, details?.discriminant];
    });
    const completions = (rows: typeof bulk) => rows.filter((row) => row.type === 'task.completed').map(({ data }) =>
      [data?.taskId, data?.verified, data?.worktreePath, data?.treeCommit]);
    expect(gateFacts(bulk)).toEqual(gateFacts(separate));
    expect(gateFacts(bulk)).toHaveLength(4 * TASK_IDS.length);
    expect(completions(bulk)).toEqual(completions(separate));
    expect(completions(bulk).map(([id]) => id)).toEqual(TASK_IDS);

    for (const rows of [bulk, separate]) {
      expect(rows.filter((row) => row.type === INTENT_EXECUTED_EVENT).map((row) => row.data?.outcome)).toEqual(['committed', 'committed']);
    }
  });

  it('SettlementParity_BulkAndIndividualBatches_ReachTheSameWorkflowPhase', async () => {
    const [bulk = [], separate = []] = await compareBatches();
    for (const rows of [bulk, separate]) {
      const moves = rows.flatMap((row, index) =>
        row.type === 'workflow.transition' && row.data?.trigger === 'settle' ? [index] : []);
      expect(moves).toHaveLength(1);
      const move = moves[0];
      if (move === undefined) throw new Error('No settlement phase move');
      expect(rows.slice(move, move + 3).map((row) => row.type)).toEqual(['workflow.transition', 'phase.exited', 'phase.entered']);
      expect(foldWorkflowState(rows)).toMatchObject({ phase: 'review' });
    }
    const taskStanding = (rows: typeof bulk) => {
      const tasks = foldWorkflowState(rows).tasks as readonly { id: string; status: string }[];
      return tasks.map(({ id, status }) => [id, status]);
    };
    expect(taskStanding(bulk)).toEqual(taskStanding(separate));
    expect(taskStanding(bulk)).toEqual(TASK_IDS.map((id) => [id, 'complete']));
  });
});
