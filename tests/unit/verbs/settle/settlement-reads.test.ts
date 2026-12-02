/**
 * Tests for the reads that decide a settlement verdict. The pure cases build the rows, the capsule,
 * the claims and the runs by hand. Each case compares its result with a value worked out by hand.
 *
 * One case runs `handleSettle` end to end on a real store. Another call completes a task while the
 * segment of the other task runs, and the read after the segments finds its accepted standing.
 *
 * @oracle-sources: ../../../../src/verbs/settle/settlement-reads.ts, the facts, outcomes and traces worked out by hand in each case
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RemitCapsuleV1 } from '../../../../src/contract/capsule/remit-capsule.js';
import { baseValidCapsule as corpusCapsule } from '../../../helpers/capsule/remit-capsule-fixtures.js';
import { deriveMcpCallerIdentity, snapshotCallerAuthorization } from '../../../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { mintDispatchContext, runWithDispatchContext } from '../../../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../../../src/events/store.js';
import { ExecutionSettledData } from '../../../../src/events/schemas.js';
import type { ToolResult } from '../../../../src/format.js';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import { productionExecuteDeps, type LeafHandler } from '../../../../src/verbs/execute/executor.js';
import { commitPreparedCapsule } from '../../../../src/verbs/prepare/prepared-record.js';
import type { SettlementClaim, TaskStanding } from '../../../../src/verbs/settle/adjudicate.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import type { IntentReceipt } from '../../../../src/verbs/execute/types.js';
import {
  haltIsGateVerdict,
  judgeSettlement,
  settlementFactsOf,
  type EvidenceCheck,
  type SettlementInputs,
  type VerificationRun,
} from '../../../../src/verbs/settle/settlement-reads.js';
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

const VERIFY = 'task-verify';
const SECOND = 'task-second';
const DIGEST = { algorithm: 'sha256', value: 'a'.repeat(64) };

/** A capsule whose results use independent tasks, so these read proofs need no fork claim. */
function baseValidCapsule(): RemitCapsuleV1 {
  const base = corpusCapsule();
  return { ...base, graph: { ...base.graph, dependencies: [] } };
}

/** The base capsule with a second task beside `task-verify`. Both tasks are required, and both have terms. */
function twoTaskCapsule(): RemitCapsuleV1 {
  const base = baseValidCapsule();
  return {
    ...base,
    graph: { ...base.graph, tasks: [...base.graph.tasks, { taskId: SECOND, title: 'the second task' }] },
    contracts: {
      ...base.contracts,
      taskResults: {
        ...base.contracts.taskResults,
        [SECOND]: [
          { name: 'passed', type: 'boolean', required: true },
          { name: 'worktreePath', type: 'string', required: false },
        ],
      },
    },
    settlementContract: {
      requiredResults: [VERIFY, SECOND],
      taskVerification: {
        [VERIFY]: { riskTier: 'low', boundaryTouching: false, baseRef: 'feature/capsule-corpus' },
        [SECOND]: { riskTier: 'low', boundaryTouching: false, baseRef: 'feature/capsule-corpus' },
      },
    },
  };
}

/** A completed claim of one task, with no evidence. */
function passing(taskId: string): SettlementClaim {
  return { taskId, fields: { passed: true }, evidence: [] };
}

/** The inputs of one attempt with no deviation, no decision and no blob check. */
function inputsOf(capsule: RemitCapsuleV1, claims: readonly SettlementClaim[]): SettlementInputs {
  return { capsule, claims, deviations: [], decided: () => undefined, round: 0, evidenceChecks: new Map() };
}

/** Mark a task as already authenticated by the caller of the pure judge. */
function withAcceptedTask(inputs: SettlementInputs, taskId: string): SettlementInputs {
  const commit = 'a'.repeat(40);
  return {
    ...inputs,
    acceptedStanding: new Map([[taskId, {
      taskId,
      headCommit: commit,
      coordinate: {
        protocolVersion: '1', taskId, capsule: inputs.capsule.identity, repository: '/fixture/.git',
        rootBaseCommit: commit, diffBaseCommit: commit, observedHeadCommit: commit, blockers: [],
      },
      outerOperationId: 'settle:fixture',
      segmentOperationId: 'settle-task:fixture',
      segmentRecordSequence: 3,
      segmentRecord: { eventId: 'evt-fixture', sequence: 3, timestamp: '2026-01-01T00:00:00Z' },
      completionSequence: 4,
      staticAnalysisSequence: 2,
      worktreePath: '/fixture/task',
      runBundle: { artifactId: 'run-bundle:fixture', digest: { algorithm: 'sha256', value: DIGEST.value } },
      recheck: () => true,
    }]]),
  };
}

/** The completion row of one task, as another writer or a segment appends it. */
function completion(taskId: string, sequence: number): { type: string; sequence: number; data: unknown } {
  return { type: 'task.completed', sequence, data: { taskId, verified: true } };
}

/** The facts of rows with no revision and no citation. */
function factsOf(rows: readonly { type: string; sequence: number; data: unknown }[]): ReturnType<typeof settlementFactsOf> {
  return settlementFactsOf(rows, { pinnedSequence: 1, cited: [] });
}

/** A run that verified its task, with the trace that the executor receipt gives. */
function verifiedRun(taskId: string): VerificationRun {
  return {
    kind: 'ran',
    outcome: { kind: 'verified' },
    trace: { taskId, outcome: 'verified', operationId: `settle-task:run-of-${taskId}` },
  };
}

describe('judgeSettlement — the outcome of each task from the facts and the runs', () => {
  /**
   * Both claims pass their shape checks. Authenticated standing covers `task-second`.
   * `task-verify` has no run and needs a segment. After its run, nothing is needed.
   */
  it('JudgeSettlement_AClaimWithoutARunOrAcceptedStanding_NeedsASegment', () => {
    const inputs = withAcceptedTask(inputsOf(twoTaskCapsule(), [passing(VERIFY), passing(SECOND)]), SECOND);
    const facts = factsOf([]);

    const before = judgeSettlement(inputs, facts, new Map());
    expect(before.verifies).toBe(true);
    expect(before.needsSegment).toEqual([VERIFY]);
    expect(before.alreadyComplete).toEqual([SECOND]);
    expect(before.traces).toEqual([{ taskId: SECOND, outcome: 'already-complete' }]);

    const after = judgeSettlement(inputs, facts, new Map([[VERIFY, verifiedRun(VERIFY)]]));
    expect(after.needsSegment).toEqual([]);
    expect(after.verdict.outcome).toBe('settled');
    expect(after.verdict.acceptedTasks).toEqual([SECOND, VERIFY]);
    expect(after.traces).toEqual([
      { taskId: SECOND, outcome: 'already-complete' },
      { taskId: VERIFY, outcome: 'verified', operationId: 'settle-task:run-of-task-verify' },
    ]);
  });

  /**
   * One segment halted outside a gate and the other failed a gate. Bare completion rows preserve both outcomes.
   */
  it('JudgeSettlement_BareCompletionRowsPreserveHaltedAndFailedRuns', () => {
    const inputs = inputsOf(twoTaskCapsule(), [passing(VERIFY), passing(SECOND)]);
    const runs = new Map<string, VerificationRun>([
      [
        VERIFY,
        {
          kind: 'refused',
          halted: true,
          result: { success: false, error: { code: 'INTENT_SEGMENT_FAILED', message: 'the segment halted' } },
        },
      ],
      [
        SECOND,
        {
          kind: 'ran',
          outcome: { kind: 'failed', failedLeaf: 'check_mock_boundary', message: 'the gate refused' },
          trace: {
            taskId: SECOND,
            outcome: 'failed',
            operationId: 'settle-task:run-of-task-second',
            failedLeaf: 'check_mock_boundary',
            message: 'the gate refused',
          },
        },
      ],
    ]);

    const open = judgeSettlement(inputs, factsOf([]), runs);
    expect(open.refusal).toEqual({
      success: false,
      error: { code: 'INTENT_SEGMENT_FAILED', message: 'the segment halted' },
    });
    expect(open.alreadyComplete).toEqual([]);

    const complete = judgeSettlement(inputs, factsOf([completion(VERIFY, 5), completion(SECOND, 6)]), runs);
    expect(complete).toEqual(open);
  });

  /** A refused run that did not halt is not an answer about its task, so a completion row does not change it. */
  it('JudgeSettlement_ARefusedRunThatDidNotHalt_IsTheRefusalAlsoWhenItsTaskIsComplete', () => {
    const inputs = inputsOf(baseValidCapsule(), [passing(VERIFY)]);
    const runs = new Map<string, VerificationRun>([
      [
        VERIFY,
        {
          kind: 'refused',
          halted: false,
          result: { success: false, error: { code: 'OPERATION_DIGEST_MISMATCH', message: 'a different claim' } },
        },
      ],
    ]);

    const judgement = judgeSettlement(inputs, factsOf([completion(VERIFY, 3)]), runs);

    expect(judgement.refusal).toEqual({
      success: false,
      error: { code: 'OPERATION_DIGEST_MISMATCH', message: 'a different claim' },
    });
    expect(judgement.alreadyComplete).toEqual([]);
  });

  /** Another writer stored the completion of the task while its segment verified it. The trace stays the trace of the run. */
  it('JudgeSettlement_AVerifiedRunWhoseTaskIsNowComplete_StaysVerified', () => {
    const inputs = inputsOf(baseValidCapsule(), [passing(VERIFY)]);

    const judgement = judgeSettlement(inputs, factsOf([completion(VERIFY, 3)]), new Map([[VERIFY, verifiedRun(VERIFY)]]));

    expect(judgement.alreadyComplete).toEqual([]);
    expect(judgement.traces).toEqual([
      { taskId: VERIFY, outcome: 'verified', operationId: 'settle-task:run-of-task-verify' },
    ]);
    expect([...judgement.outcomes]).toEqual([[VERIFY, { kind: 'verified' }]]);
    expect(judgement.verdict.outcome).toBe('settled');
    expect(judgement.verdict.acceptedTasks).toEqual([VERIFY]);
  });

  /**
   * A claim reports `task-second` as blocked. An unauthenticated completion row leaves the explicit status unresolved.
   */
  it('JudgeSettlement_BareCompletionRowsPreserveExplicitClaimStatus', () => {
    const blocked: SettlementClaim = { taskId: SECOND, status: 'blocked', reason: 'waits on a review', fields: {}, evidence: [] };
    const inputs = inputsOf(twoTaskCapsule(), [passing(VERIFY), blocked]);
    const runs = new Map([[VERIFY, verifiedRun(VERIFY)]]);

    const open = judgeSettlement(inputs, factsOf([completion(VERIFY, 4)]), runs);
    expect(open.verdict.outcome).toBe('corrective-capsule');
    expect(open.verdict.unresolved).toEqual([{ taskId: SECOND, cause: 'task-blocked' }]);

    const complete = judgeSettlement(inputs, factsOf([completion(VERIFY, 4), completion(SECOND, 5)]), runs);
    expect(complete).toEqual(open);
  });

  /**
   * A deviation names `task-second`. Authenticated standing finishes the task even if the plan shows it pending. The decision round reads the decision first. No decision answers the
   * deviation, so it waits for approval, and its task gets no check.
   */
  it('JudgeSettlement_AuthenticatedStandingFinishesATaskWithAPendingPlanStatus', () => {
    const deviation = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite', affectedTasks: [SECOND] };
    const pending = (): TaskStanding => ({ kind: 'pending' });
    const inputs = withAcceptedTask({
      ...inputsOf(twoTaskCapsule(), [passing(VERIFY)]), deviations: [deviation], planStanding: pending,
    }, SECOND);
    const facts = factsOf([]);

    const submitted = judgeSettlement(inputs, facts, new Map());
    expect(submitted.verdict.outcome).toBe('rejected');
    expect(submitted.verdict.findings.map((finding) => [finding.kind, finding.subject])).toEqual([
      ['deviation-names-finished-task', SECOND],
    ]);

    const deciding = judgeSettlement({ ...inputs, round: 1 }, facts, new Map());
    expect(deciding.verdict.findings.map((finding) => [finding.kind, finding.subject])).toEqual([
      ['deviation-awaiting-approval', 'invalidated-assumption'],
    ]);
  });

  /**
   * A revision after the prepared record names a claimed task. A revision at the sequence of the record
   * does not count. The batch is stale and needs no segment.
   */
  it('SettlementFactsOf_ARevisionAfterThePin_MakesTheBatchStale', () => {
    const revision = (sequence: number, nextDesignVersion: number, affectedTasks: readonly string[]): { type: string; sequence: number; data: unknown } => ({
      type: 'design.revised',
      sequence,
      data: {
        operationId: `settle:revision-${sequence}`,
        workflowId: 'wf-capsule-corpus',
        capsuleVersion: 7,
        batchId: `batch-revision-${sequence}`,
        priorDesignVersion: nextDesignVersion - 1,
        nextDesignVersion,
        deviationIds: [`deviation-${sequence}`],
        affectedTasks: [...affectedTasks],
        bundleRefs: [{ artifactId: 'run-bundle:settlement:wf-capsule-corpus:1', digest: DIGEST }],
      },
    });
    const rows = [revision(2, 2, [SECOND]), completion(SECOND, 3), revision(4, 3, [VERIFY])];

    const facts = settlementFactsOf(rows, { pinnedSequence: 2, cited: [] });
    expect([...facts.revisions]).toEqual([[VERIFY, 3]]);
    expect([...facts.completed]).toEqual([SECOND]);

    const judgement = judgeSettlement(inputsOf(twoTaskCapsule(), [passing(VERIFY)]), facts, new Map());
    expect(judgement.verifies).toBe(false);
    expect(judgement.verdict.outcome).toBe('recompile-required');
    expect(judgement.needsSegment).toEqual([]);
    expect(judgement.traces).toEqual([]);
  });
});

/** The fields that each evidence record of these cases shares. */
const EVIDENCE_BASE = {
  contractVersion: '1.0',
  phaseAttemptId: 'phase-attempt-001',
  subject: { kind: 'task', taskId: VERIFY, digest: DIGEST },
  producer: {
    producerId: 'producer.gate-runner',
    providerRef: 'provider.test-adequacy',
    providerVersion: '1.0.0',
    invocationId: 'invocation-001',
  },
  policyId: 'policy-001',
  policyDigest: DIGEST,
  contentDigest: DIGEST,
  kind: 'gate',
  verdict: 'pass',
};

/** The record that the claim cites, as a gate row of the `test` kind holds it. */
const CITED_RECORD = {
  eventVersion: '1.0',
  evidence: {
    ...EVIDENCE_BASE,
    evidenceId: 'evidence-cited',
    requirementId: 'verification-ladder:test',
    createdAt: '2026-10-22T10:00:00.000Z',
  },
};

/** A later record of the same evidence id. Its blob check is not the check of the earlier record. */
const CHANGED_RECORD = {
  eventVersion: '1.0',
  evidence: { ...CITED_RECORD.evidence, createdAt: '2026-10-22T11:00:00.000Z' },
};

/** A gate row that no claim cites, as a segment appends one for its own gate. */
const UNCITED_RECORD = {
  eventVersion: '1.0',
  evidence: {
    ...EVIDENCE_BASE,
    evidenceId: 'evidence-of-the-segment',
    requirementId: 'verification-ladder:static-analysis',
    createdAt: '2026-10-22T10:30:00.000Z',
  },
};

/** A compiler 10 capsule whose tasks sit in the task batch `delegate` with no dependency, then a document stage `notes`. */
function documentCapsule(): RemitCapsuleV1 {
  const base = baseValidCapsule();
  return { ...base, provenance: { ...base.provenance, compilerVersion: 'remit-prepare-10' },
    graph: { ...base.graph, dependencies: [], joins: [], stages: [
      { kind: 'task-batch', stageId: 'delegate', stepId: 'delegate' },
      { kind: 'document', stageId: 'notes', stepId: 'notes', fact: 'validation.docsUpdated' },
    ] } };
}

describe('judgeSettlement — the judged stages of a compiler 10 batch', () => {
  const head = 'a'.repeat(40);

  /**
   * An accepted document claim is a judged stage only when the batch moves the phase.
   * A task whose gate failed makes the batch corrective for that task. The record then holds no judged stage, and the fold sets no document fact.
   */
  it('JudgeSettlement_TaskCorrectiveBatch_JudgesNoDocumentStage', () => {
    const inputs: SettlementInputs = { ...inputsOf(documentCapsule(), [passing(VERIFY)]),
      documents: [{ stageId: 'notes', head, paths: ['docs/notes.md'] }],
      documentObservations: new Map([['notes', { kind: 'observed', head, missing: [] }]]) };
    const failed = judgeSettlement(inputs, factsOf([]), new Map<string, VerificationRun>([[VERIFY, {
      kind: 'ran',
      outcome: { kind: 'failed', failedLeaf: 'check_mock_boundary', message: 'the gate refused' },
      trace: { taskId: VERIFY, outcome: 'failed', operationId: 'settle-task:run-of-task-verify', failedLeaf: 'check_mock_boundary', message: 'the gate refused' },
    }]]));
    expect(failed.verdict.outcome).toBe('corrective-capsule');
    expect(failed.judgedStages).toBeUndefined();
    const verified = judgeSettlement(inputs, factsOf([]), new Map([[VERIFY, verifiedRun(VERIFY)]]));
    expect(verified.verdict.findings).toEqual([]);
    expect(verified.verdict.outcome).toBe('settled');
    expect(verified.judgedStages).toEqual([{ kind: 'document', stepId: 'notes', fact: 'validation.docsUpdated', head, paths: ['docs/notes.md'] }]);
  });
});

describe('judgeSettlement — the cited evidence', () => {
  const CITED = { kind: 'test', ref: 'evidence-cited' };
  const KEY = 'test\u0000evidence-cited';
  const claim: SettlementClaim = { taskId: VERIFY, fields: { passed: true }, evidence: [CITED] };
  const intact: EvidenceCheck = { record: CITED_RECORD, intact: true };

  /**
   * The segment of the task appends a gate row that no claim cites. The facts hold only the cited record,
   * and the check that the call made before the segment still covers it.
   */
  it('JudgeSettlement_AnUncitedEvidenceRow_ChangesNoFact', () => {
    const rows = [
      { type: 'admission.evidence-recorded', sequence: 2, data: CITED_RECORD },
      completion(VERIFY, 4),
      { type: 'admission.evidence-recorded', sequence: 5, data: UNCITED_RECORD },
    ];

    const facts = settlementFactsOf(rows, { pinnedSequence: 1, cited: [CITED] });
    expect([...facts.cited.keys()]).toEqual([KEY]);
    expect(facts.cited.get(KEY)).toEqual({ key: KEY, record: CITED_RECORD });

    const inputs: SettlementInputs = { ...inputsOf(baseValidCapsule(), [claim]), evidenceChecks: new Map([[KEY, intact]]) };
    const judgement = judgeSettlement(inputs, facts, new Map([[VERIFY, verifiedRun(VERIFY)]]));
    expect(judgement.needsEvidenceCheck).toEqual([]);
    expect(judgement.verdict.outcome).toBe('settled');
    expect(judgement.verdict.findings).toEqual([]);
  });

  /**
   * A later row replaces the cited record, so the check of the earlier record does not cover it. The
   * judgement names the record for a new check, and until then the evidence does not resolve.
   */
  it('JudgeSettlement_ACitedRecordThatChangedAfterItsCheck_NeedsANewCheck', () => {
    const rows = [
      { type: 'admission.evidence-recorded', sequence: 2, data: CITED_RECORD },
      { type: 'admission.evidence-recorded', sequence: 5, data: CHANGED_RECORD },
    ];
    const inputs: SettlementInputs = { ...inputsOf(baseValidCapsule(), [claim]), evidenceChecks: new Map([[KEY, intact]]) };

    const judgement = judgeSettlement(inputs, settlementFactsOf(rows, { pinnedSequence: 1, cited: [CITED] }), new Map());

    expect(judgement.needsEvidenceCheck).toEqual([{ key: KEY, record: CHANGED_RECORD }]);
    expect(judgement.verifies).toBe(false);
    expect(judgement.verdict.findings.map((finding) => [finding.kind, finding.subject])).toEqual([
      ['inadmissible-evidence', 'evidence-cited'],
    ]);
  });
});

const STREAM = 'feat-settlement-reads';
/** The capabilities that the composed leaves declare. The gate runner also needs a trusted caller. */
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'remit', 'admission:issue-gate-evidence'];

/** The live handler of one leaf of the orchestrate table. */
function liveHandler(action: string): LeafHandler {
  const handler = ACTION_HANDLERS[action];
  if (handler === undefined) throw new Error(`the orchestrate table has no ${action}`);
  return handler;
}

/** A caller with the capabilities of the composed leaves. */
function correlation(): ReturnType<typeof mintDispatchContext> {
  const identity = deriveMcpCallerIdentity({ sessionId: 'settlement-reads-fixture' });
  return mintDispatchContext(undefined, snapshotCallerAuthorization(identity, createInMemoryResolver(CAPABILITIES)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

describe('settle — the read after the segments', () => {
  let stateDir: string;
  let store: EventStore;
  let repository: Awaited<ReturnType<typeof settlementRepository>>;
  const wiring = (): DispatchContext => ({ stateDir, eventStore: store, enableTelemetry: false });

  beforeEach(async () => {
    stateDir = makeTempDir('settlement-reads-');
    store = new EventStore(stateDir);
    await store.initialize();
    repository = await settlementRepository('feature/settlement');
    for (const taskId of [VERIFY, SECOND]) await repository.addTask(taskId);
    await seedActivePhaseAttempt(store, STREAM, { repoRoot: repository.checkout });
    await store.append(STREAM, { type: 'workflow.transition', data: { from: 'plan-review', to: 'delegate' } });
    const base = twoTaskCapsule();
    const fixture = settlementFixture({
      capsule: { ...base, identity: { ...base.identity, workflowId: STREAM } },
      scope: await scopeOfCheckout(repository.checkout),
      baseCommit: repository.baseCommit,
      baseRef: repository.integrationBranch,
      profile: nodeTestProfile(),
      tasks: [task(VERIFY), task(SECOND)],
    });
    await runWithDispatchContext(correlation(), () =>
      commitPreparedCapsule(wiring(), {
        streamId: STREAM,
        operationId: `seed:${fixture.capsule.identity.capsuleVersion}`,
        requestDigest: `sha256:seed-${fixture.capsule.identity.capsuleVersion}`,
        workflowType: 'feature',
        capsule: fixture.capsule,
        definition: fixture.definition,
        plan: { digest: fixture.planDigest, designRecord: fixture.designRecord },
      }),
    );
  });

  afterEach(async () => {
    store.close();
    await rmrfAsync(stateDir);
    await rmrfAsync(repository.root);
  });

  it('Settle_AnotherBatchCompletesAnUnclaimedTaskDuringVerification_AdvancesWithItsStanding', async () => {
    const claim = (taskId: string) => ({ taskId, fields: { passed: true, worktreePath: repository.treeOf(taskId) }, evidence: [] });
    const run = (batchId: string, taskId: string, handlers = ACTION_HANDLERS): Promise<ToolResult> =>
      runWithDispatchContext(correlation(), () => handleSettle({
        featureId: STREAM, capsuleVersion: 7, batchId, claims: [claim(taskId)],
      }, stateDir, wiring(), { execute: productionExecuteDeps(handlers, 'verb') }));
    const completesTheSecondTask: LeafHandler = async (args, leafStateDir, leafCtx) => {
      const completed = await run('completes-second', SECOND);
      expect(completed).toMatchObject({ success: true, data: { acceptedTasks: [SECOND] } });
      return liveHandler('check_mock_boundary')(args, leafStateDir, leafCtx);
    };

    const result = await run('batch-first', VERIFY, { ...ACTION_HANDLERS, check_mock_boundary: completesTheSecondTask });

    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({
      outcome: 'settled',
      acceptedTasks: [VERIFY],
      findings: [],
      phaseMove: { kind: 'moved', from: 'delegate', to: 'review' },
      verification: [
        { taskId: SECOND, outcome: 'already-complete' },
        expect.objectContaining({ taskId: VERIFY, outcome: 'verified' }),
      ],
    });
    const records = (await store.query(STREAM, { type: 'execution.settled' })).map((row) => ExecutionSettledData.parse(row.data));
    expect(records.map((record) => [record.batchId, record.acceptedTasks])).toEqual([
      ['completes-second', [SECOND]],
      ['batch-first', [VERIFY]],
    ]);
    const completions = (await store.query(STREAM, { type: 'task.completed' })).map((row) =>
      isRecord(row.data) ? row.data.taskId : undefined,
    );
    expect(completions).toEqual([SECOND, VERIFY]);
  });
});

/** A failed receipt of the task-completion runbook that halted at `failedLeaf`. */
function haltedReceipt(failedLeaf: string | undefined, failure?: IntentReceipt['failure']): IntentReceipt {
  return {
    operationId: 'op-halted',
    intent: 'task-completion',
    outcome: 'failed',
    leaves: [],
    ...(failedLeaf === undefined ? {} : { failedLeaf }),
    tailSequence: 0,
    requestDigest: `sha256:${'b'.repeat(64)}`,
    ...(failure === undefined ? {} : { failure }),
    interaction: { leavesExecuted: 0, eventsAppended: 0, requests: 1, deferred: [] },
  };
}

describe('haltIsGateVerdict — the class of a halt', () => {
  /** A halt at a gate leaf of the current runbook is a verdict about the work. */
  it('HaltAtACurrentGateLeaf_IsAVerdict', () => {
    expect(haltIsGateVerdict(haltedReceipt('check_static_analysis'))).toBe(true);
    expect(haltIsGateVerdict(haltedReceipt('check_contract_drift'))).toBe(true);
  });

  /** A stored receipt can name the retired kill probe as its failed leaf. The current runbook will not use it as a new verdict. */
  it('StoredReceiptHaltedAtTheRetiredKillProbe_IsNotAVerdict', () => {
    expect(haltIsGateVerdict(haltedReceipt('check_test_adequacy'))).toBe(false);
  });

  /** A halt at the completion leaf records the result and is not a verdict. */
  it('HaltAtTheCompletionLeaf_IsNotAVerdict', () => {
    expect(haltIsGateVerdict(haltedReceipt('task_complete'))).toBe(false);
  });

  /** A leaf that neither the runbook nor the retired set names is not a verdict. */
  it('HaltAtAnUnknownLeaf_IsNotAVerdict', () => {
    expect(haltIsGateVerdict(haltedReceipt('check_does_not_exist'))).toBe(false);
  });

  /** A receipt without a failed leaf is not a verdict. */
  it('ReceiptWithoutAFailedLeaf_IsNotAVerdict', () => {
    expect(haltIsGateVerdict(haltedReceipt(undefined))).toBe(false);
  });

  /** A broken emission contract is not a verdict, also at a gate leaf and at the retired leaf. */
  it('BrokenEmissionContract_IsNotAVerdict', () => {
    const violated = { code: 'INTENT_EMISSION_CONTRACT_VIOLATED', message: 'the leaf emitted no event' } as const;
    expect(haltIsGateVerdict(haltedReceipt('check_static_analysis', violated))).toBe(false);
    expect(haltIsGateVerdict(haltedReceipt('check_test_adequacy', violated))).toBe(false);
  });
});
