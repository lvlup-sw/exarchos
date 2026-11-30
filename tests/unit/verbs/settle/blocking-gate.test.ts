// `settle` over the full shipped task-completion runbook, when a blocking gate blocks.
//
// The integration suite is a blocking gate of that runbook, and it runs for real here through a spawning test executor.
// The capsule stamps the task high-tier. The claimed worktree is a git repository whose branch ships a test that fails on the change.
// The suite exits with a red code, and the gate blocks on a success carrier.
// The batch must need a correction with the halt named, and the stream must hold no completion.
//
// The fixture also passes lint, typecheck, and the quality check.
// A segment that lets the verdict through thus runs on to a completion that static analysis admits.
// An unresolved task here can only come from the integration suite.
//
// @oracle-sources: ../../../../src/verbs/settle/handler.ts, the rows a real event store holds after the batch, read back by type rather than off the receipt

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import type { ExarchosCapsuleV1 } from '../../../../src/contract/capsule/exarchos-capsule.js';
import {
  baseValidCapsule as corpusCapsule,
} from '../../../../src/contract/capsule/exarchos-capsule-fixtures.js';
import {
  deriveMcpCallerIdentity,
  snapshotCallerAuthorization,
} from '../../../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import {
  mintDispatchContext,
  runWithDispatchContext,
} from '../../../../src/dispatch/dispatch-context.js';
import { ExecutionSettledData } from '../../../../src/events/schemas.js';
import { EventStore } from '../../../../src/events/store.js';
import type { ToolResult } from '../../../../src/format.js';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import {
  INTENT_EXECUTED_EVENT,
  productionExecuteDeps,
} from '../../../../src/verbs/execute/executor.js';
import { commitPreparedCapsule } from '../../../../src/verbs/prepare/prepared-record.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import type { SettlementReceipt } from '../../../../src/verbs/settle/types.js';
import { createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt } from '../../../../tools/test-helpers/trusted-context.js';
import { settlementFixture } from '../../../helpers/capsule/settlement-fixture.js';
import { task } from '../../../helpers/capsule/prepared-authority.js';
import { scopeOfCheckout } from '../../../helpers/scoped-capsule.js';
import { scopedRepository, type ScopedRepository } from '../../../helpers/scoped-repository.js';
import { nodeTestProfile } from '../../../helpers/verification-profile.js';

vi.mock('../../../../src/verbs/verification/check-executor.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/verbs/verification/check-executor.js')>(),
  runApprovedCheck: (await import('../../../helpers/verification/check-executor.js')).spawningExecutor().executor,
}));

const STREAM = 'feat-settle-blocking-gate';

/** Bind the corpus fixture to the stream that records its custody. */
function baseValidCapsule() {
  const capsule = corpusCapsule();
  return { ...capsule, identity: { ...capsule.identity, workflowId: STREAM } };
}
const CAPSULE_VERSION = 9;
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'mcp:exarchos', 'admission:issue-gate-evidence'];
/** The cheapest npm script that exits 0. */
const OK = 'node -e ""';

let stateDir: string;
let store: EventStore;
let repository: ScopedRepository;

function wiring(): DispatchContext {
  return { stateDir, eventStore: store, enableTelemetry: false };
}

function correlation(): ReturnType<typeof mintDispatchContext> {
  const identity = deriveMcpCallerIdentity({ sessionId: 'settle-blocking-gate' });
  return mintDispatchContext(
    undefined,
    snapshotCallerAuthorization(identity, createInMemoryResolver(CAPABILITIES)),
  );
}

/** A task branch that changes the source and ships a test that fails on the change. */
function failingTaskWorktree(): Promise<string> {
  return repository.worktreeFor('task-verify', {
    'src/answer.mjs': 'export const answer = 42;\n',
    'src/answer.test.mjs': "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { answer } from './answer.mjs';\n\ntest('answer', () => {\n  assert.strictEqual(answer, 41);\n});\n",
  });
}

/**
 * The base capsule, with its one required task stamped high-tier so the integration
 * suite runs, measured from the branch the task worktree forked from.
 */
function highTierCapsule(): ExarchosCapsuleV1 {
  const base = baseValidCapsule();
  return {
    ...base,
    identity: { ...base.identity, capsuleVersion: CAPSULE_VERSION },
    settlementContract: {
      ...base.settlementContract,
      taskVerification: { 'task-verify': { riskTier: 'high', boundaryTouching: false, baseRef: 'main' } },
    },
  };
}

async function seedPrepared(capsule: ExarchosCapsuleV1): Promise<void> {
  const profile = nodeTestProfile();
  const terms = capsule.settlementContract.taskVerification?.['task-verify'];
  if (terms === undefined) throw new Error('Fixture has no task terms');
  const fixture = settlementFixture({
    capsule,
    scope: await scopeOfCheckout(repository.checkout),
    baseCommit: repository.baseCommit,
    baseRef: repository.integrationBranch,
    profile,
    tasks: [task('task-verify', { riskTier: terms.riskTier, boundaryTouching: terms.boundaryTouching, testFiles: ['src/answer.test.mjs'] })],
  });
  await runWithDispatchContext(correlation(), () =>
    commitPreparedCapsule(wiring(), {
      streamId: STREAM,
      operationId: `seed:${capsule.identity.capsuleVersion}`,
      requestDigest: `sha256:seed-${capsule.identity.capsuleVersion}`,
      workflowType: fixture.definition.name,
      capsule: fixture.capsule,
      definition: fixture.definition,
      plan: { digest: fixture.planDigest, designRecord: fixture.designRecord },
    }),
  );
}

async function settle(raw: Record<string, unknown>): Promise<ToolResult> {
  return runWithDispatchContext(correlation(), () =>
    handleSettle(raw, stateDir, wiring(), {
      execute: productionExecuteDeps(ACTION_HANDLERS, 'exarchos_orchestrate'),
    }),
  );
}

function receiptOf(result: ToolResult): SettlementReceipt {
  expect(result.success, JSON.stringify(result)).toBe(true);
  if (!result.success) throw new Error('unreachable');
  return result.data as unknown as SettlementReceipt;
}

async function rowsOf(type: string): Promise<Record<string, unknown>[]> {
  return (await store.query(STREAM))
    .filter((event) => event.type === type)
    .map((event) => event.data as Record<string, unknown>);
}

beforeEach(async () => {
  stateDir = await mkdtemp(path.join(tmpdir(), 'settle-blocking-gate-'));
  store = new EventStore(stateDir);
  await store.initialize();
  const scripts = { 'test:files': 'node --test', 'test:run': 'node --test', lint: OK, typecheck: OK, 'quality-check': OK };
  repository = await scopedRepository({
    integrationBranch: 'feature/settlement',
    files: {
      'package.json': JSON.stringify({ name: 'settle-blocking-gate', private: true, scripts }),
      'src/answer.mjs': 'export const answer = 41;\n',
    },
  });
  await seedActivePhaseAttempt(store, STREAM, { repoRoot: repository.checkout });
  await seedPrepared(highTierCapsule());
});

afterEach(async () => {
  store.close();
  await rmrfAsync(stateDir);
  await rmrfAsync(repository.root);
});

describe('settle — a blocking gate that blocks', () => {
  it('Settle_AnIntegrationSuiteThatBlocks_LeavesTheTaskUnresolvedAndLeavesNoCompletion', async () => {
    const worktreePath = await failingTaskWorktree();
    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: CAPSULE_VERSION,
        batchId: 'batch-failing',
        claims: [{ taskId: 'task-verify', fields: { passed: true, worktreePath }, evidence: [] }],
      }),
    );

    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.findings.map((f) => [f.kind, f.subject, f.at])).toEqual([
      ['verification-failed', 'task-verify', 'claims[0]'],
    ]);
    expect(receipt.findings[0]?.message).toContain(
      "leaf 'check_integration_suite' is a blocking gate and its verdict blocked (passed: false",
    );
    expect(receipt.verification).toEqual([
      expect.objectContaining({ taskId: 'task-verify', outcome: 'failed', failedLeaf: 'check_integration_suite' }),
    ]);

    expect(await rowsOf('task.completed')).toEqual([]);
    expect((await rowsOf(INTENT_EXECUTED_EVENT)).map((row) => row.outcome)).toEqual(['failed']);
    const gates = (await rowsOf('gate.executed')).filter((row) => row.gateName === 'integration-suite');
    expect(gates.map((row) => [row.gateName, row.passed])).toEqual([['integration-suite', false]]);
    expect(gates[0]?.details).not.toHaveProperty('discriminant');
    expect(gates[0]?.details).toMatchObject({ verdict: 'fail' });

    const [settled] = await rowsOf('execution.settled');
    expect(ExecutionSettledData.parse(settled).outcome).toBe('corrective-capsule');
    expect(ExecutionSettledData.parse(settled).findingCounts).toEqual([
      { kind: 'verification-failed', count: 1 },
    ]);
  });
});
