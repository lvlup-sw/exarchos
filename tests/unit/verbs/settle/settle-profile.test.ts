/**
 * Tests for the verification profile in `settle`.
 *
 * Settlement refuses an unapproved profile before configuration reads or verification. Each leaf receives
 * the approved profile through the dispatch context. The segment request digest describes the normalized
 * arguments, while prepared custody authenticates the profile.
 *
 * Each case records the capsule through the production prepare commit. The cases use a real event store,
 * scoped Git worktrees, and the shipped task-completion runbook. Gate wrappers record the pinned terms.
 *
 * @oracle-sources: ../../../../src/verbs/settle/handler.ts, the rows of the real store after each call, and the context and the args that each leaf receives
 */

import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CapsuleScope, ExarchosCapsuleV1 } from '../../../../src/contract/capsule/exarchos-capsule.js';
import { baseValidCapsule as corpusCapsule } from '../../../../src/contract/capsule/exarchos-capsule-fixtures.js';
import { deriveMcpCallerIdentity, snapshotCallerAuthorization } from '../../../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { mintDispatchContext, runWithDispatchContext } from '../../../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../../../src/events/store.js';
import type { ToolResult } from '../../../../src/format.js';
import { ALL_RUNBOOKS } from '../../../../src/runbooks/definitions.js';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import { productionExecuteDeps, type LeafHandler } from '../../../../src/verbs/execute/executor.js';
import { commitPreparedCapsule } from '../../../../src/verbs/prepare/prepared-record.js';
import type { StaticAnalysisResult } from '../../../../src/verbs/pure/static-analysis.js';
import type { ProposedDeviation } from '../../../../src/verbs/settle/adjudicate.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import type { SettlementReceipt } from '../../../../src/verbs/settle/types.js';
import { createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import type { PinnedVerificationProfile, VerificationProfile } from '../../../../src/workflow/verification/profile.js';
import { makeTempDir, rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt } from '../../../../tools/test-helpers/trusted-context.js';
import { task } from '../../../helpers/capsule/prepared-authority.js';
import { settlementFixture } from '../../../helpers/capsule/settlement-fixture.js';
import { settlementRepository } from '../../../helpers/capsule/settlement-repository.js';
import { scopeOfCheckout } from '../../../helpers/scoped-capsule.js';
import { nodeTestProfile, pinnedTestProfile } from '../../../helpers/verification-profile.js';

vi.mock('../../../../src/verbs/verification/check-executor.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/verbs/verification/check-executor.js')>(),
  runApprovedCheck: (await import('../../../helpers/verification/check-executor.js')).spawningExecutor().executor,
}));

/** The gates that the mocks below wrap, and the profile in the args of each call, in call order. */
const gateCalls = vi.hoisted(() => {
  const calls: { readonly gate: string; readonly profile: unknown }[] = [];
  return {
    calls,
    recording<Args extends object, Rest extends unknown[], Result>(
      gate: string,
      handler: (args: Args, ...rest: Rest) => Promise<Result>,
    ): (args: Args, ...rest: Rest) => Promise<Result> {
      return async (args, ...rest) => {
        calls.push({ gate, profile: 'verificationProfile' in args ? args.verificationProfile : undefined });
        return handler(args, ...rest);
      };
    },
  };
});

vi.mock('../../../../src/verbs/gates/contract-drift-handler.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/verbs/gates/contract-drift-handler.js')>();
  return { ...actual, handleContractDrift: gateCalls.recording('check_contract_drift', actual.handleContractDrift) };
});

vi.mock('../../../../src/verbs/gates/mock-boundary-handler.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/verbs/gates/mock-boundary-handler.js')>();
  return { ...actual, handleMockBoundary: gateCalls.recording('check_mock_boundary', actual.handleMockBoundary) };
});

vi.mock('../../../../src/verbs/gates/check-integration-suite.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/verbs/gates/check-integration-suite.js')>();
  return { ...actual, handleCheckIntegrationSuite: gateCalls.recording('check_integration_suite', actual.handleCheckIntegrationSuite) };
});

vi.mock('../../../../src/verbs/gates/static-analysis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/verbs/gates/static-analysis.js')>();
  return { ...actual, handleStaticAnalysis: gateCalls.recording('check_static_analysis', actual.handleStaticAnalysis) };
});

vi.mock('../../../../src/verbs/pure/static-analysis.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/verbs/pure/static-analysis.js')>();
  return {
    ...actual,
    runStaticAnalysis: (): StaticAnalysisResult => ({ status: 'pass', passCount: 1, failCount: 0, skipCount: 0, output: 'passed' }),
  };
});

const STREAM = 'feat-settle-profile-unit';

/** Bind the corpus fixture to the stream that records its custody. */
function baseValidCapsule() {
  const capsule = corpusCapsule();
  return { ...capsule, identity: { ...capsule.identity, workflowId: STREAM } };
}
const VERIFY = 'task-verify';
/** The version of the capsule of each case. Each case prepares one capsule. */
const VERSION = 7;
/** The capabilities that the composed leaves declare. The gate runner also needs a trusted caller. */
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'mcp:exarchos', 'admission:issue-gate-evidence'];
/** The gates that the mocks of this file wrap, in the order of the shipped runbook. */
const WRAPPED_GATES = [
  'check_contract_drift',
  'check_mock_boundary',
  'check_integration_suite',
  'check_static_analysis',
];
/** The deviation of each held batch. The capsule lists its kind as material, so the batch waits on a decision. */
const MATERIAL: ProposedDeviation = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };
/** The bytes of a config edit after prepare. A comment loads as an empty config. */
const EDITED_CONFIG = '# an edit after prepare\n';

/**
 * Base result and deviation terms for one low-tier task.
 * Its envelope lists `invalidated-assumption` as material and requires approval, so a batch with that deviation is held.
 */
function batchCapsule(): ExarchosCapsuleV1 {
  const base = baseValidCapsule();
  return {
    ...base,
    contracts: {
      ...base.contracts,
      deviationEnvelope: {
        allowedDeviationKinds: ['invalidated-assumption'],
        materialDeviationKinds: ['invalidated-assumption'],
        requiresApproval: true,
      },
    },
    settlementContract: {
      requiredResults: [VERIFY],
      taskVerification: { [VERIFY]: { riskTier: 'low', boundaryTouching: false, baseRef: 'feature/capsule-corpus' } },
    },
  };
}

let stateDir: string;
let store: EventStore;
let repository: Awaited<ReturnType<typeof settlementRepository>>;
/** The scope of the temp checkout that a scoped capsule pins. */
let scope: CapsuleScope;

function wiring(): DispatchContext {
  return { stateDir, eventStore: store, enableTelemetry: false };
}

/** A caller with the capabilities of the composed leaves. */
function correlation(): ReturnType<typeof mintDispatchContext> {
  const identity = deriveMcpCallerIdentity({ sessionId: 'settle-profile-fixture' });
  return mintDispatchContext(undefined, snapshotCallerAuthorization(identity, createInMemoryResolver(CAPABILITIES)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One leaf that a segment ran, and the pinned profile of its context. */
interface LeafRun {
  readonly action: string;
  readonly pinned: PinnedVerificationProfile | undefined;
}

/** The live orchestrate table, with a wrapper on each leaf that records its run. */
function recordingTable(runs: LeafRun[]): Readonly<Record<string, LeafHandler>> {
  return Object.fromEntries(
    Object.entries(ACTION_HANDLERS).map(([action, handler]): [string, LeafHandler] => [
      action,
      async (args, leafStateDir, leafCtx) => {
        runs.push({ action, pinned: leafCtx?.verificationProfile });
        return handler(args, leafStateDir, leafCtx);
      },
    ]),
  );
}

/** The leaves of the shipped task-completion runbook, in order. */
function shippedLeaves(): readonly string[] {
  const shipped = ALL_RUNBOOKS.find((entry) => entry.id === 'task-completion');
  if (shipped === undefined) throw new Error('the task-completion runbook is missing');
  return shipped.steps.map((step) => step.action);
}

/** Records one capsule as prepared, through the production commit. */
async function seedPrepared(profile: VerificationProfile, approved = true): Promise<void> {
  const fixture = settlementFixture({
    capsule: batchCapsule(), scope, baseCommit: repository.baseCommit, baseRef: repository.integrationBranch,
    profile, tasks: [task(VERIFY)],
  });
  const { verificationProfileApproval: _approval, ...unapproved } = fixture.capsule.settlementContract;
  const capsule = approved ? fixture.capsule : { ...fixture.capsule, settlementContract: unapproved };
  await runWithDispatchContext(correlation(), () =>
    commitPreparedCapsule(wiring(), {
      streamId: STREAM,
      operationId: `seed:${capsule.identity.capsuleVersion}`,
      requestDigest: `sha256:seed-${capsule.identity.capsuleVersion}`,
      workflowType: fixture.definition.name,
      capsule,
      definition: fixture.definition,
      plan: { digest: fixture.planDigest, designRecord: fixture.designRecord },
    }),
  );
}

/** A claim that the task is complete. */
function completedClaim(): Record<string, unknown> {
  return { taskId: VERIFY, fields: { passed: true, worktreePath: repository.treeOf(VERIFY) }, evidence: [] };
}

/** One settle call with the given request. `runs` receives each leaf that the call ran. */
async function settle(raw: Record<string, unknown>, runs: LeafRun[] = []): Promise<ToolResult> {
  return runWithDispatchContext(correlation(), () =>
    handleSettle({ featureId: STREAM, capsuleVersion: VERSION, ...raw }, stateDir, wiring(), {
      execute: productionExecuteDeps(recordingTable(runs), 'exarchos_orchestrate'),
    }),
  );
}

function isReceipt(value: unknown): value is SettlementReceipt {
  return isRecord(value) && typeof value.operationId === 'string' && typeof value.outcome === 'string' && Array.isArray(value.acceptedTasks);
}

function receiptOf(result: ToolResult): SettlementReceipt {
  expect(result.success, JSON.stringify(result)).toBe(true);
  if (!isReceipt(result.data)) throw new Error(`the call returned no receipt: ${JSON.stringify(result)}`);
  return result.data;
}

/** The code and the message of a refusal. */
function refusalOf(result: ToolResult): { readonly code: string; readonly message: string } {
  expect(result.success, JSON.stringify(result)).toBe(false);
  return { code: result.error?.code ?? '', message: result.error?.message ?? '' };
}

/** The number of rows of the stream. A call that records nothing leaves it as it was. */
async function rowCount(): Promise<number> {
  return (await store.query(STREAM)).length;
}

/** The tasks that the stream records complete. */
async function completedTasks(): Promise<unknown[]> {
  return (await store.query(STREAM, { type: 'task.completed' })).map((row) => (isRecord(row.data) ? row.data.taskId : undefined));
}

/** The request digest of the segment of the task when the capsule pins the given profile. */
async function segmentDigestUnder(profile: VerificationProfile): Promise<string> {
  await seedPrepared(profile);
  const receipt = receiptOf(await settle({ batchId: 'batch-digest', claims: [completedClaim()] }));
  const operationId = receipt.verification?.[0]?.operationId;
  if (operationId === undefined) throw new Error('the receipt names no segment');
  const claim = store.getAppender().ensureSqliteBackendSync().lookupOperationClaim(operationId);
  if (claim === undefined) throw new Error('the store holds no claim of the segment');
  return claim.requestDigest;
}

/** Opens a new store with an active phase attempt and a new temp checkout. */
async function openStore(): Promise<void> {
  stateDir = makeTempDir('settle-profile-unit-');
  store = new EventStore(stateDir);
  await store.initialize();
  await seedActivePhaseAttempt(store, STREAM, { repoRoot: repository.checkout });
  scope = await scopeOfCheckout(repository.checkout);
}

/** Closes the store of the case and removes its directory. */
async function closeStore(): Promise<void> {
  store.close();
  await rmrfAsync(stateDir);
}

beforeEach(async () => {
  gateCalls.calls.splice(0);
  repository = await settlementRepository('feature/settlement');
  await repository.addTask(VERIFY);
  await openStore();
});

afterEach(async () => {
  await closeStore();
  await rmrfAsync(repository.root);
});

describe('settle — missing verification profile approval', () => {
  it('Settle_AnUnapprovedProfile_IsRefusedBeforeAnySegmentAndRecordsNothing', async () => {
    await seedPrepared(nodeTestProfile(), false);
    const before = await rowCount();
    const runs: LeafRun[] = [];
    const batch = { batchId: 'batch-unapproved', claims: [completedClaim()] };

    const refused = refusalOf(await settle(batch, runs));
    expect(refused).toMatchObject({
      code: 'CAPSULE_UNRESOLVED',
      message: expect.stringContaining('Prepare again with the approved profile digest'),
    });

    await writeFile(path.join(scope.checkout, '.exarchos.yml'), EDITED_CONFIG, 'utf-8');
    expect(refusalOf(await settle(batch, runs))).toEqual(refused);
    expect(runs).toEqual([]);
    expect(await rowCount()).toBe(before);
    expect(await completedTasks()).toEqual([]);
  });

  it('Settle_AnUnapprovedProfile_CannotHoldOrDecideABatch', async () => {
    await seedPrepared(nodeTestProfile(), false);
    const before = await rowCount();
    const runs: LeafRun[] = [];
    const batchId = 'batch-unapproved';

    for (const request of [
      { batchId, claims: [completedClaim()], deviations: [MATERIAL] },
      { batchId, decisions: [{ deviationId: 'old', decision: 'accepted', actor: 'human:reviewer', rationale: 'Reviewed' }] },
      { batchId, decisions: [{ deviationId: 'old', decision: 'rejected', actor: 'human:reviewer', rationale: 'Reviewed' }] },
    ]) {
      expect(refusalOf(await settle(request, runs))).toMatchObject({
        code: 'CAPSULE_UNRESOLVED',
        message: expect.stringContaining('no approved verification profile'),
      });
    }
    expect(runs).toEqual([]);
    expect(await rowCount()).toBe(before);
  });
});

describe('settle — the pinned profile of a segment', () => {
  /**
   * Each leaf of the shipped runbook gets the pin in its context, and each wrapped gate gets it in its args.
   * The list of leaves comes from the runbook. The list of wrapped gates names the gates that the mocks of this file record.
   */
  it('Settle_EachLeafOfTheSegment_GetsThePinnedProfile', async () => {
    await seedPrepared(nodeTestProfile());
    const runs: LeafRun[] = [];

    const receipt = receiptOf(await settle({ batchId: 'batch-profiled', claims: [completedClaim()] }, runs));

    expect(receipt.acceptedTasks).toEqual([VERIFY]);
    const pinned = pinnedTestProfile(VERSION);
    expect(runs).toEqual(shippedLeaves().map((action) => ({ action, pinned })));
    expect(gateCalls.calls).toEqual(WRAPPED_GATES.map((gate) => ({ gate, profile: pinned })));
  });

  /**
   * Two stores settle the same batch under two profiles. The segment of each one has the same request digest.
   * The profile goes through the context, so the digest of an earlier segment does not move, and it replays as before.
   */
  it('Settle_TheRequestDigestOfASegment_DoesNotCoverTheProfile', async () => {
    const digest = await segmentDigestUnder(nodeTestProfile());
    await closeStore();
    await openStore();

    const underAnotherProfile = await segmentDigestUnder({ ...nodeTestProfile(), toolchains: ['another-toolchain'] });

    expect(digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(underAnotherProfile).toBe(digest);
  });
});
