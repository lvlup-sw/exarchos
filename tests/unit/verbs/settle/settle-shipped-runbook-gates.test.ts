/**
 * `settle` over the full shipped task-completion runbook, with the real static-analysis, contract-drift and integration-suite gates.
 *
 * Each case claims one task in a real git worktree, and the batch runs the real leaves through npm.
 * A pinned unresolved static-analysis check halts the batch on `task_complete`. The refusal names the route that works under a pin.
 * A pinned profile with no contract tool gives an advisory skip, so the task settles with a skipped qualifier.
 * A high-tier task halts on a suite that fails or has no command. A medium-tier task skips the suite by policy.
 *
 * @oracle-sources: ../../../../src/verbs/settle/handler.ts, the receipt of the batch, the rows a real event store holds after it, read back by type, and the carrier of the real gate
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
  UNRESOLVED_LINT_REASON,
  integrationProfile,
  nodeTestProfile,
  unresolvedIntegrationTerm,
  unresolvedLintProfile,
} from '../../../helpers/verification-profile.js';

vi.mock('../../../../src/verbs/verification/check-executor.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/verbs/verification/check-executor.js')>(),
  runApprovedCheck: (await import('../../../helpers/verification/check-executor.js')).spawningExecutor().executor,
}));

const STREAM = 'feat-settle-shipped-runbook-gates';

/** Bind the corpus fixture to the stream that records its custody. */
function baseValidCapsule() {
  const capsule = corpusCapsule();
  return { ...capsule, identity: { ...capsule.identity, workflowId: STREAM } };
}
const TASK = 'task-verify';
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'remit', 'admission:issue-gate-evidence'];
/** The cheapest npm script that exits 0. */
const OK = 'node -e ""';
/** Each case runs the real probe, and the suite or static analysis, through npm. */
const CASE_TIMEOUT_MS = 60_000;

let stateDir: string;
let store: EventStore;
let repository: ScopedRepository;
/** The repositories that the case opened. Each one is removed after the case. */
let openedRepositories: ScopedRepository[];
/** The result of each run of the integration-suite leaf. */
let suiteResults: ToolResult[];

function wiring(): DispatchContext {
  return { stateDir, eventStore: store, enableTelemetry: false };
}

/** A caller with the capabilities of the composed leaves. */
function correlation(): ReturnType<typeof mintDispatchContext> {
  const identity = deriveMcpCallerIdentity({ sessionId: 'settle-shipped-runbook-gates' });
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

/** Opens a scoped repository with the given npm scripts and files, and seeds the active phase attempt on its checkout. */
async function openRepository(scripts: Readonly<Record<string, string>>, files: Readonly<Record<string, string>>): Promise<void> {
  repository = await scopedRepository({
    integrationBranch: 'feature/settlement',
    files: { 'package.json': JSON.stringify({ name: 'fixture', private: true, scripts }), ...files },
  });
  openedRepositories.push(repository);
  await seedActivePhaseAttempt(store, STREAM, { repoRoot: repository.checkout });
}

/** The terms of the one required task of a capsule. */
interface TaskTerms {
  readonly capsuleVersion: number;
  readonly riskTier: RiskTier;
  readonly boundaryTouching: boolean;
}

/** The base capsule, with its one required task under `terms`, and the given profile. */
function capsuleOf(terms: TaskTerms, verificationProfile: VerificationProfile): RemitCapsuleV1 {
  const base = baseValidCapsule();
  return {
    ...base,
    identity: { ...base.identity, capsuleVersion: terms.capsuleVersion },
    settlementContract: {
      ...base.settlementContract,
      taskVerification: { [TASK]: { riskTier: terms.riskTier, boundaryTouching: terms.boundaryTouching, baseRef: 'main' } },
      verificationProfile,
    },
  };
}

/** Records the capsule as prepared, through the production commit. */
async function seedPrepared(capsule: RemitCapsuleV1, testFiles: string[] = []): Promise<void> {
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
    tasks: [task(TASK, { riskTier: terms.riskTier, boundaryTouching: terms.boundaryTouching, testFiles })],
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

/** One settle call that claims the task in `worktreePath`, in the given batch under the given capsule version. */
async function settle(worktreePath: string, capsuleVersion: number, batchId: string): Promise<ToolResult> {
  return runWithDispatchContext(correlation(), () =>
    handleSettle(
      {
        featureId: STREAM,
        capsuleVersion,
        batchId,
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

/** The `gate.executed` rows of one gate. */
async function gateRows(gateName: string): Promise<readonly Record<string, unknown>[]> {
  return (await rowsOf('gate.executed')).filter((row) => row.gateName === gateName);
}

/** The task module in the base of a pinned case. */
const TASK_MODULE = { 'src/task.mjs': 'export const value = 1;\n' };
/** The change to the task module that a pinned case claims. */
const CHANGED_TASK_MODULE = { 'src/task.mjs': 'export const value = 2;\n' };
/** The capsule version that the integration-suite cases pin. */
const SUITE_CAPSULE_VERSION = 9;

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

/** Records a capsule whose one task is at `riskTier` under the given profile, with the test that the task adds. */
async function seedTier(riskTier: RiskTier, profile: VerificationProfile): Promise<void> {
  await seedPrepared(capsuleOf({ capsuleVersion: SUITE_CAPSULE_VERSION, riskTier, boundaryTouching: false }, profile), ['src/a.test.mjs']);
}

/** One high-tier halt on the suite leaf: the profile, the worktree, and what the receipt, the suite row and the leaf result state. */
interface SuiteHalt {
  readonly name: string;
  readonly profile: () => VerificationProfile;
  readonly breaksTheSuite: boolean;
  readonly finding: string;
  readonly suiteRow: Record<string, unknown>;
  readonly leafData: Record<string, unknown>;
}

/** The high-tier halts on the suite leaf. A suite that fails gives `fail`, and a suite with no command gives `indeterminate`. */
const SUITE_HALTS: readonly SuiteHalt[] = [
  {
    name: 'Settle_AHighTierTaskWhoseSuiteFails_IsNotAccepted',
    profile: nodeTestProfile,
    breaksTheSuite: true,
    finding: "leaf 'check_integration_suite' is a blocking gate and its verdict blocked (passed: false)",
    suiteRow: { passed: false, details: { verdict: 'fail', taskId: TASK } },
    leafData: { passed: false, verdict: 'fail' },
  },
  {
    name: 'Settle_AHighTierTaskWithAnUnresolvedSuite_IsNotAccepted',
    profile: () => integrationProfile(unresolvedIntegrationTerm()),
    breaksTheSuite: false,
    finding: "discriminant 'profile-unresolved'",
    suiteRow: { passed: false, details: { verdict: 'indeterminate' } },
    leafData: {
      passed: false,
      verdict: 'indeterminate',
      discriminant: 'profile-unresolved',
      reason: expect.stringContaining(`pinned by capsule v${SUITE_CAPSULE_VERSION}. ${UNRESOLVED_INTEGRATION_REASON}`),
    },
  },
];

beforeEach(async () => {
  stateDir = await mkdtemp(path.join(tmpdir(), 'settle-shipped-runbook-gates-'));
  store = new EventStore(stateDir);
  await store.initialize();
  openedRepositories = [];
  suiteResults = [];
});

afterEach(async () => {
  store.close();
  await rmrfAsync(stateDir);
  await Promise.all(openedRepositories.map((opened) => rmrfAsync(opened.root)));
});

describe('settle — a pinned unresolved term', () => {
  /**
   * The task is low tier, so the policy skips the probe, and the real static analysis and `task_complete` run.
   * The worktree holds the `lint`, `typecheck` and `quality-check` scripts, and the pin says that `lint` is unresolved. The pin decides.
   * A skip does not halt the segment, so `task_complete` runs and refuses. The batch halts on that refusal, and no task is accepted.
   * The killing assertion: the old gate reads the worktree, its three scripts pass, and no refusal names the route of a pin.
   */
  it('Settle_APinnedUnresolvedCheck_NamesTheCheckoutANewPrepareAndANewBatch', async () => {
    const capsuleVersion = 9;
    await openRepository({ lint: OK, typecheck: OK, 'quality-check': OK }, TASK_MODULE);
    const worktreePath = await repository.worktreeFor(TASK, CHANGED_TASK_MODULE);
    await seedPrepared(capsuleOf({ capsuleVersion, riskTier: 'low', boundaryTouching: false }, unresolvedLintProfile()));

    const result = await settle(worktreePath, capsuleVersion, 'batch-pinned-unresolved');

    expect(result.success, JSON.stringify(result)).toBe(false);
    expect(result.error?.code).toBe('INTENT_SEGMENT_FAILED');
    expect(await rowsOf('task.completed')).toEqual([]);
    const [gate] = await gateRows('static-analysis');
    expect(gate?.passed).toBe(false);
    expect(gate?.details).toMatchObject({
      skipped: true,
      discriminant: 'profile-unresolved',
      reason: expect.stringContaining(`pinned by capsule v${capsuleVersion}. ${UNRESOLVED_LINT_REASON}`),
    });
    const message = result.error?.message ?? '';
    expect(message).toContain("halted on 'task_complete'");
    expect(message).toContain(`A rerun under capsule v${capsuleVersion} gives the same skip.`);
    expect(message).toContain('at the checkout');
    expect(message).toContain('Then prepare again, and claim the task in a new batch.');
  }, CASE_TIMEOUT_MS);

  /**
   * The task is low tier and touches a boundary, so the policy runs contract drift and static analysis and skips the probe.
   * The shared Node profile leaves `contract.codegen` and `contract.diff` unresolved. The skip is advisory, so the task is accepted, and the trace marks the gate as skipped.
   * The killing assertion: the old carrier states `skipped: true` and no discriminant, so the qualifier of the trace names neither the discriminant nor a reason.
   */
  it('Settle_ANoContractToolSkip_GivesASkippedQualifierWithProfileUnresolved', async () => {
    const capsuleVersion = 11;
    await openRepository({ lint: OK, typecheck: OK, 'quality-check': OK, 'test:run': OK }, TASK_MODULE);
    const worktreePath = await repository.worktreeFor(TASK, CHANGED_TASK_MODULE);
    await repository.land(TASK);
    await seedPrepared(capsuleOf({ capsuleVersion, riskTier: 'low', boundaryTouching: true }, nodeTestProfile()));

    const result = await settle(worktreePath, capsuleVersion, 'batch-no-contract-tool');

    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({
      outcome: 'settled',
      verification: [
        expect.objectContaining({
          taskId: TASK,
          outcome: 'verified',
          qualifiers: [
            {
              gate: 'contract-drift',
              mark: 'skipped',
              discriminant: 'profile-unresolved',
              reason: expect.stringMatching(new RegExp(`^pinned by capsule v${capsuleVersion}\\. contract\\.codegen: .* contract\\.diff: `)),
            },
          ],
        }),
      ],
    });
    const [gate] = await gateRows('contract-drift');
    expect(gate?.details).toMatchObject({ skipped: true, discriminant: 'profile-unresolved' });
    expect(await rowsOf('task.completed')).toHaveLength(1);
  }, CASE_TIMEOUT_MS);
});

describe('settle — the integration-suite leaf', () => {
  beforeEach(async () => {
    await openRepository(
      { 'test:files': 'node --test', 'test:run': 'node --test', lint: OK, typecheck: OK },
      { 'src/a.mjs': moduleWith('a', 1), 'src/b.mjs': moduleWith('b', 2), 'src/b.test.mjs': testOf('b', 2) },
    );
  });

  /**
   * A high-tier task halts on the suite leaf, and no task is accepted. The suite row and the leaf result state the verdict.
   * A suite that exits 1 on the test that the task broke gives `fail`.
   * A suite with no command gives `indeterminate` with `profile-unresolved`. A skip does not halt a segment, so neither carrier has a `skipped` field.
   * The killing assertion: with the task reverted, no leaf runs the suite, and the task is accepted.
   */
  it.each(SUITE_HALTS.map((halt): [string, SuiteHalt] => [halt.name, halt]))('%s', async (_name, { profile, breaksTheSuite, finding, suiteRow, leafData }) => {
    await seedTier('high', profile());

    const receipt = receiptOf(await settle(await taskWorktree(breaksTheSuite), SUITE_CAPSULE_VERSION, 'batch-integration-leaf'));

    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.verification).toEqual([
      expect.objectContaining({ taskId: TASK, outcome: 'failed', failedLeaf: 'check_integration_suite' }),
    ]);
    expect(receipt.findings[0]?.message).toContain(finding);
    expect(await rowsOf('task.completed')).toEqual([]);
    const gates = await rowsOf('gate.executed');
    expect(gates.map((row) => row.gateName)).toEqual(['contract-drift', 'mock-boundary', 'integration-suite']);
    const [suite] = await gateRows('integration-suite');
    expect(suite).toMatchObject(suiteRow);
    expect(suite?.details).not.toHaveProperty('skipped');
    const [leaf] = suiteResults;
    expect(leaf?.data).toMatchObject(leafData);
    expect(leaf?.data).not.toHaveProperty('skipped');
  }, CASE_TIMEOUT_MS);

  /** Medium risk skips the suite in the red task worktree. The corrected integration tip must still pass. */
  it('Settle_AMediumTierTask_SkipsTheSuiteByPolicy', async () => {
    await seedTier('medium', nodeTestProfile());

    const worktree = await taskWorktree(true);
    await repository.land(TASK);
    await repository.worktreeFor('fix-integrated-suite', { 'src/b.mjs': moduleWith('b', 2) });
    await repository.land('fix-integrated-suite');
    const receipt = receiptOf(await settle(worktree, SUITE_CAPSULE_VERSION, 'batch-integration-leaf'));

    expect(receipt.outcome, JSON.stringify(receipt.findings)).toBe('settled');
    expect(receipt.acceptedTasks).toEqual([TASK]);
    expect(await gateRows('integration-suite')).toEqual([
      expect.objectContaining({ passed: false, details: expect.objectContaining({ skipped: true, discriminant: 'skipped-by-policy' }) }),
    ]);
    expect(await rowsOf('task.completed')).toHaveLength(1);
  }, CASE_TIMEOUT_MS);
});
