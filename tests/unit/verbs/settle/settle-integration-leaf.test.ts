/**
 * `settle` over the full shipped task-completion runbook, with the integration-suite leaf.
 *
 * The claimed worktree is a real git repository. Its branch changes `src/a.mjs`, and it adds a test of that change.
 * In the branch that breaks the suite, the task also breaks another test of the repository.
 * A high-tier task then halts on the suite, and a medium-tier task skips the suite by policy.
 *
 * @oracle-sources: ../../../../src/verbs/settle/handler.ts, the rows a real event store holds after the batch, and the carrier of the real gate
 */

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RemitCapsuleV1 } from '../../../../src/contract/capsule/remit-capsule.js';
import { baseValidCapsule as corpusCapsule } from '../../../helpers/capsule/remit-capsule-fixtures.js';
import { deriveMcpCallerIdentity, snapshotCallerAuthorization } from '../../../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { mintDispatchContext, runWithDispatchContext } from '../../../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../../../src/events/store.js';
import type { ToolResult } from '../../../../src/format.js';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import { productionExecuteDeps, type LeafHandler } from '../../../../src/verbs/execute/executor.js';
import { commitPreparedCapsule } from '../../../../src/verbs/prepare/prepared-record.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import type { SettlementReceipt } from '../../../../src/verbs/settle/types.js';
import { createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import type { RiskTier } from '../../../../src/workflow/verification-policy.js';
import type { VerificationProfile } from '../../../../src/workflow/verification/profile.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt } from '../../../../tools/test-helpers/trusted-context.js';
import { settlementFixture } from '../../../helpers/capsule/settlement-fixture.js';
import { task } from '../../../helpers/capsule/prepared-authority.js';
import { scopeOfCheckout } from '../../../helpers/scoped-capsule.js';
import { scopedRepository, type ScopedRepository } from '../../../helpers/scoped-repository.js';
import {
  UNRESOLVED_INTEGRATION_REASON,
  integrationProfile,
  nodeTestProfile,
  unresolvedIntegrationTerm,
} from '../../../helpers/verification-profile.js';

vi.mock('../../../../src/verbs/verification/check-executor.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/verbs/verification/check-executor.js')>(),
  runApprovedCheck: (await import('../../../helpers/verification/check-executor.js')).spawningExecutor().executor,
}));

const STREAM = 'feat-settle-integration-leaf';

/** Bind the corpus fixture to the stream that records its custody. */
function baseValidCapsule() {
  const capsule = corpusCapsule();
  return { ...capsule, identity: { ...capsule.identity, workflowId: STREAM } };
}
const TASK = 'task-verify';
const CAPSULE_VERSION = 9;
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'remit', 'admission:issue-gate-evidence'];
/** The cheapest npm script that exits 0. */
const OK = 'node -e ""';
/** Each case runs the real probe, and the suite or static analysis, through npm. */
const CASE_TIMEOUT_MS = 60_000;

let stateDir: string;
let store: EventStore;
let repository: ScopedRepository;
/** The result of each run of the integration-suite leaf. */
let suiteResults: ToolResult[];

function wiring(): DispatchContext {
  return { stateDir, eventStore: store, enableTelemetry: false };
}

/** A caller with the capabilities of the composed leaves. */
function correlation(): ReturnType<typeof mintDispatchContext> {
  const identity = deriveMcpCallerIdentity({ sessionId: 'settle-integration-leaf' });
  return mintDispatchContext(undefined, snapshotCallerAuthorization(identity, createInMemoryResolver(CAPABILITIES)));
}

/** A module that exports one value. */
function moduleWith(name: string, value: number): string {
  return `export const ${name} = ${value};\n`;
}

/** A test that asserts the value of one module. */
function testOf(name: string, value: number): string {
  return [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    `import { ${name} } from './${name}.mjs';`,
    '',
    `test('${name}', () => assert.equal(${name}, ${value}));`,
    '',
  ].join('\n');
}

/**
 * A task branch that changes `src/a.mjs` and adds the test of that change.
 * When `breaksTheSuite` is true, the branch also breaks the test of `src/b.mjs`.
 */
async function taskWorktree(breaksTheSuite: boolean): Promise<string> {
  return repository.worktreeFor(TASK, {
    'src/a.mjs': moduleWith('a', 11),
    'src/a.test.mjs': testOf('a', 11),
    ...(breaksTheSuite ? { 'src/b.mjs': moduleWith('b', 3) } : {}),
  });
}

/** The base capsule, with its one required task at `riskTier`, and the given profile. */
function capsuleOf(riskTier: RiskTier, verificationProfile: VerificationProfile): RemitCapsuleV1 {
  const base = baseValidCapsule();
  return {
    ...base,
    identity: { ...base.identity, capsuleVersion: CAPSULE_VERSION },
    settlementContract: {
      ...base.settlementContract,
      taskVerification: { [TASK]: { riskTier, boundaryTouching: false, baseRef: 'main' } },
      verificationProfile,
    },
  };
}

/** Records the capsule as prepared, through the production commit. */
async function seedPrepared(capsule: RemitCapsuleV1): Promise<void> {
  const profile = capsule.settlementContract.verificationProfile;
  if (profile === undefined) throw new Error('Fixture has no profile');
  const terms = capsule.settlementContract.taskVerification?.[TASK];
  if (terms === undefined) throw new Error('Fixture has no task terms');
  const fixture = settlementFixture({
    capsule,
    scope: await scopeOfCheckout(repository.checkout),
    baseCommit: repository.baseCommit,
    baseRef: repository.integrationBranch,
    profile,
    tasks: [task(TASK, { riskTier: terms.riskTier, boundaryTouching: terms.boundaryTouching, testFiles: ['src/a.test.mjs'] })],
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

/** The live orchestrate table, with a wrapper on the integration-suite leaf that records its result. */
function recordingTable(): Readonly<Record<string, LeafHandler>> {
  const suite = ACTION_HANDLERS.check_integration_suite;
  if (suite === undefined) throw new Error('the orchestrate table holds no integration-suite handler');
  const recording: LeafHandler = async (args, leafStateDir, leafCtx) => {
    const result = await suite(args, leafStateDir, leafCtx);
    suiteResults.push(result);
    return result;
  };
  return { ...ACTION_HANDLERS, check_integration_suite: recording };
}

/** One settle call that claims the task in `worktreePath`. */
async function settle(worktreePath: string): Promise<ToolResult> {
  return runWithDispatchContext(correlation(), () =>
    handleSettle(
      {
        featureId: STREAM,
        capsuleVersion: CAPSULE_VERSION,
        batchId: 'batch-integration-leaf',
        claims: [{ taskId: TASK, fields: { passed: true, worktreePath }, evidence: [] }],
      },
      stateDir,
      wiring(),
      { execute: productionExecuteDeps(recordingTable(), 'verb') },
    ),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isReceipt(value: unknown): value is SettlementReceipt {
  return isRecord(value) && typeof value.operationId === 'string' && typeof value.outcome === 'string' && Array.isArray(value.acceptedTasks);
}

function receiptOf(result: ToolResult): SettlementReceipt {
  expect(result.success, JSON.stringify(result)).toBe(true);
  if (!isReceipt(result.data)) throw new Error(`the call returned no receipt: ${JSON.stringify(result)}`);
  return result.data;
}

/** The data of each row of the given type. */
async function rowsOf(type: string): Promise<readonly Record<string, unknown>[]> {
  return (await store.query(STREAM)).filter((event) => event.type === type).map((event) => (isRecord(event.data) ? event.data : {}));
}

/** The one `gate.executed` row of the integration suite. */
async function suiteRows(): Promise<readonly Record<string, unknown>[]> {
  return (await rowsOf('gate.executed')).filter((row) => row.gateName === 'integration-suite');
}

beforeEach(async () => {
  stateDir = await mkdtemp(path.join(tmpdir(), 'settle-integration-leaf-'));
  store = new EventStore(stateDir);
  await store.initialize();
  const scripts = { 'test:files': 'node --test', 'test:run': 'node --test', lint: OK, typecheck: OK };
  repository = await scopedRepository({
    integrationBranch: 'feature/settlement',
    files: {
      'package.json': JSON.stringify({ name: 'settle-integration-leaf', private: true, scripts }),
      'src/a.mjs': moduleWith('a', 1),
      'src/b.mjs': moduleWith('b', 2),
      'src/b.test.mjs': testOf('b', 2),
    },
  });
  await seedActivePhaseAttempt(store, STREAM, { repoRoot: repository.checkout });
  suiteResults = [];
});

afterEach(async () => {
  store.close();
  await rmrfAsync(stateDir);
  await rmrfAsync(repository.root);
});

describe('settle — the integration-suite leaf', () => {
  /** The pinned suite exits 1 on the test that the task broke. The killing assertion: with the task reverted, no leaf runs the suite, and the task is accepted. */
  it('Settle_AHighTierTaskWhoseSuiteFails_IsNotAccepted', async () => {
    await seedPrepared(capsuleOf('high', nodeTestProfile()));

    const receipt = receiptOf(await settle(await taskWorktree(true)));

    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.verification).toEqual([
      expect.objectContaining({ taskId: TASK, outcome: 'failed', failedLeaf: 'check_integration_suite' }),
    ]);
    expect(receipt.findings[0]?.message).toContain("leaf 'check_integration_suite' is a blocking gate and its verdict blocked (passed: false)");
    expect(await rowsOf('task.completed')).toEqual([]);
    const gates = await rowsOf('gate.executed');
    expect(gates.map((row) => row.gateName)).toEqual(['contract-drift', 'mock-boundary', 'integration-suite']);
    const [suite] = await suiteRows();
    expect(suite).toMatchObject({ passed: false, details: { verdict: 'fail', taskId: TASK } });
  }, CASE_TIMEOUT_MS);

  /**
   * The suite has no command. The segment halts on the leaf, and the row is `indeterminate`.
   * The carrier states `profile-unresolved` and has no `skipped` field, because a skip does not halt a segment.
   * The killing assertion: with the task reverted, the segment has no integration leaf, and the task is accepted.
   */
  it('Settle_AHighTierTaskWithAnUnresolvedSuite_IsNotAccepted', async () => {
    await seedPrepared(capsuleOf('high', integrationProfile(unresolvedIntegrationTerm())));

    const receipt = receiptOf(await settle(await taskWorktree(false)));

    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.verification).toEqual([
      expect.objectContaining({ taskId: TASK, outcome: 'failed', failedLeaf: 'check_integration_suite' }),
    ]);
    expect(receipt.findings[0]?.message).toContain("discriminant 'profile-unresolved'");
    expect(await rowsOf('task.completed')).toEqual([]);
    const gates = await rowsOf('gate.executed');
    expect(gates.map((row) => row.gateName)).toEqual(['contract-drift', 'mock-boundary', 'integration-suite']);
    const [suite] = await suiteRows();
    expect(suite).toMatchObject({ passed: false, details: { verdict: 'indeterminate' } });
    expect(suite?.details).not.toHaveProperty('skipped');

    const [leaf] = suiteResults;
    expect(leaf?.data).toMatchObject({
      passed: false,
      verdict: 'indeterminate',
      discriminant: 'profile-unresolved',
      reason: expect.stringContaining(`pinned by capsule v${CAPSULE_VERSION}. ${UNRESOLVED_INTEGRATION_REASON}`),
    });
    expect(leaf?.data).not.toHaveProperty('skipped');
  }, CASE_TIMEOUT_MS);

  /** Medium risk skips the suite in the red task worktree. The corrected integration tip must still pass. */
  it('Settle_AMediumTierTask_SkipsTheSuiteByPolicy', async () => {
    await seedPrepared(capsuleOf('medium', nodeTestProfile()));

    const worktree = await taskWorktree(true);
    await repository.land(TASK);
    await repository.worktreeFor('fix-integrated-suite', { 'src/b.mjs': moduleWith('b', 2) });
    await repository.land('fix-integrated-suite');
    const receipt = receiptOf(await settle(worktree));

    expect(receipt.outcome, JSON.stringify(receipt.findings)).toBe('settled');
    expect(receipt.acceptedTasks).toEqual([TASK]);
    expect(await suiteRows()).toEqual([
      expect.objectContaining({ passed: false, details: expect.objectContaining({ skipped: true, discriminant: 'skipped-by-policy' }) }),
    ]);
    expect(await rowsOf('task.completed')).toHaveLength(1);
  }, CASE_TIMEOUT_MS);
});
