// Tests for `settle` end to end, with a real event store and a real content-addressed bundle
// store in a temporary directory.
//
// These tests prove what a unit test of the adjudicator cannot. The ledger record references bytes
// in custody. Settle answers a replay from the durable claim and does not compute it again. A
// capsule gets adjudication only when a prepare call recorded it. A refusal before any effect
// leaves the store unchanged.
//
// `commitPreparedCapsule`, the commit function of the prepare handler, seeds each prepared capsule,
// so no second producer of that record can drift from the real one. Verification uses the live
// orchestrate handler table over the shipped task-completion runbook. The static-analysis provider
// checks a file committed in each task branch. Prepared custody carries the command and Git scope.
//
// @oracle-sources: ../../../../src/verbs/settle/handler.ts, the persisted operation claim the SQLite appender hands back on a replay which is read out of the store rather than rebuilt in process

import { describe,it,expect,beforeEach,afterEach } from 'vitest';

import {
deriveLocalOperatorIdentity,
snapshotCallerAuthorization,
} from '../../../../src/dispatch/caller-identity.js';
import { INFRA_STREAM_IDS } from '../../../../src/dispatch/core/infra-streams.js';
import {
mintDispatchContext,
runWithDispatchContext,
} from '../../../../src/dispatch/dispatch-context.js';
import {
BUNDLE_REF_FIELD,
SETTLED_EVENT_TYPES,
type BundleRefV1,
} from '../../../../src/events/bundle/digest-references.js';
import {
ExecutionSettledData,
OrchestrateIntentExecutedData
} from '../../../../src/events/schemas.js';
import { findStepOrAction } from '../../../../src/registry/internal-steps.js';
import { settleActions } from '../../../../src/registry/actions/orchestrate/settle.js';
import { ALL_RUNBOOKS } from '../../../../src/runbooks/definitions.js';
import {
INTENT_EXECUTED_EVENT,type LeafHandler
} from '../../../../src/verbs/execute/executor.js';
import {
ladderRequirementId,
readGateEvidenceRecords,
selectSubject,
} from '../../../../src/verbs/gates/durable-gate-producer.js';
import { runGate } from '../../../../src/verbs/gates/gate-runner.js';
import { SKIPPED_BY_POLICY } from '../../../../src/verbs/gates/gate-utils.js';
import { TASK_COMPLETION_LEAF_CLASSES } from '../../../../src/verbs/settle/settlement-reads.js';
import { decodeSettlementBundle } from '../../../../src/verbs/settle/settlement-bundle.js';
import { evidenceArtifactStore } from '../../../../src/workflow/admission/evidence-artifact.js';
import { seedGateEvidence } from '../../../../tools/test-helpers/trusted-context.js';
import { seedStaticAnalysisVerdict } from '../../../helpers/static-analysis-verdict.js';
import { isolatedSync } from '../../../../tools/test-helpers/spawn.js';
import {
STREAM,
baseValidCapsule,
worktreeOf,stateDir,
store,preparedCapsules,phaseAttemptId,
seededBlobs,liveHandler,seedPrepared,
seedDamagedCustody,
withVersion,openSeededStore,closeStore,
passingClaim,
failingClaim,
taskCommit,
settle,
receiptOf,
bundleBlobCount,
settledRows,
completionRows,
rowsOf,
capsuleWithTask,bundleOf
} from '../../../helpers/capsule/settle-handler-fixture.js';

beforeEach(() => openSeededStore());

afterEach(closeStore);

describe('settle — the adjudication endpoint', () => {
  /** The record payload is a summary that a reader can use without opening the bundle. */
  it('Settle_ASatisfiedBatch_SettlesAndCommitsOneRecord', async () => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-0001', claims: [passingClaim()] }),
    );
    expect(receipt.outcome).toBe('settled');
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(receipt.findings).toEqual([]);
    expect(receipt.capsule.batchId).toBe('batch-0001');

    const rows = await settledRows();
    expect(rows).toHaveLength(1);
    const data = ExecutionSettledData.parse(rows[0]?.data);
    expect(data.batchId).toBe('batch-0001');
    expect(data.capsuleVersion).toBe(7);
    expect(data.outcome).toBe('settled');
    expect(data.findingCounts).toEqual([]);
    expect(data.adjudicated.claims).toBe(1);
  });

  /**
   * The bundle is durable before the record that names it, and the reference resolves to a
   * document that a reader can decode. The bundle holds the claims and their verification,
   * which the ledger row does not hold.
   */
  it('Settle_TheCommittedRecord_ReferencesBytesInCustody', async () => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-custody', claims: [passingClaim()] }),
    );
    const refs = receipt.bundleRefs;
    expect(refs, 'the receipt carries no bundle reference').toBeDefined();
    expect(refs?.length).toBe(1);

    const rows = await settledRows();
    const rowRefs = rows[0]?.data[BUNDLE_REF_FIELD] as readonly BundleRefV1[] | undefined;
    expect(rowRefs?.length).toBe(1);

    const digest = rowRefs?.[0]?.digest;
    expect(digest).toBeDefined();
    if (digest === undefined) return;
    expect(await store.bundleStore.has(digest)).toBe('ok');

    const decoded = decodeSettlementBundle(await store.bundleStore.resolve(digest));
    expect(decoded.outcome).toBe('settled');
    expect(decoded.capsule.batchId).toBe('batch-custody');
    expect(decoded.claims).toEqual([
      { taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] },
    ]);
    expect(decoded.verification).toEqual([
      expect.objectContaining({ taskId: 'task-verify', outcome: 'verified' }),
    ]);
  });

  /**
   * The integrity oracle keys on this membership. Thus the rule that a custodial settlement must
   * reference bytes applies to these rows.
   */
  it('Settle_ThisRecord_IsARegisteredSettlementEndpoint', () => {
    expect(SETTLED_EVENT_TYPES).toContain('execution.settled');
  });

  /** A rejection is the next input of the caller, so the next call must be able to read that this batch did not settle. */
  it('Settle_ARejectedBatch_IsStillASettlementAndStillCommits', async () => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-rejected', claims: [failingClaim()] }),
    );
    expect(receipt.outcome).toBe('rejected');
    expect(receipt.findings.map((f) => f.kind)).toContain('inadmissible-evidence');

    const rows = await settledRows();
    expect(rows).toHaveLength(1);
    const data = ExecutionSettledData.parse(rows[0]?.data);
    expect(data.outcome).toBe('rejected');
    expect(data.findingCounts).toEqual([{ kind: 'inadmissible-evidence', count: 1 }]);
  });

  describe('the terms are the prepared capsule', () => {
    it('Settle_ACapsuleVersionNeverPrepared_IsRefusedBeforeAnyEffect', async () => {
      const result = await settle({ featureId: STREAM, capsuleVersion: 9, batchId: 'batch-unprepared', claims: [passingClaim()] });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.code).toBe('CAPSULE_NOT_PREPARED');
      expect(await settledRows()).toEqual([]);
      expect(await bundleBlobCount()).toBe(seededBlobs);
    });

    /**
     * The submitted capsule has the recorded version but other terms, as if a caller edited it after
     * compilation. Adjudication against it lets the caller rewrite the contract that judges its own work.
     */
    it('Settle_ASubmittedCapsuleThatIsNotTheRecordedOne_IsRefused', async () => {
      const base = baseValidCapsule();
      const edited = {
        ...base,
        contracts: { ...base.contracts, evidenceKinds: ['test', 'diff', 'anything'] },
      };
      const result = await settle({ featureId: STREAM, capsule: edited, batchId: 'batch-edited', claims: [passingClaim()] });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.code).toBe('CAPSULE_DIGEST_MISMATCH');
      expect(await settledRows()).toEqual([]);
    });

    it('Settle_ASubmittedCapsuleThatIsTheRecordedOne_Settles', async () => {
      const receipt = receiptOf(
        await settle({ featureId: STREAM, capsule: preparedCapsules.get(7), batchId: 'batch-inline', claims: [passingClaim()] }),
      );
      expect(receipt.outcome).toBe('settled');
    });

    it('Settle_AVersionThatDisagreesWithTheSubmittedCapsule_IsRefused', async () => {
      const result = await settle({
        featureId: STREAM,
        capsuleVersion: 8,
        capsule: baseValidCapsule(),
        batchId: 'batch-disagree',
        claims: [passingClaim()],
      });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.code).toBe('INVALID_INPUT');
    });

    it('Settle_NoCapsuleNamedAtAll_IsRefused', async () => {
      const result = await settle({ featureId: STREAM, batchId: 'batch-nameless', claims: [passingClaim()] });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.code).toBe('INVALID_INPUT');
        expect(result.error.message).toContain('capsuleVersion');
      }
    });

    /**
     * The reference pass uses the definition that the record pinned. A task that points at a step
     * missing from that definition gets a refusal, not an adjudication.
     */
    it('Settle_ATaskNamingAStepItsPinnedDefinitionLacks_IsUnresolved', async () => {
      await seedDamagedCustody(10, (capsule) => ({
        ...capsule,
        graph: {
          ...capsule.graph,
          tasks: capsule.graph.tasks.map((task) =>
            task.taskId === 'task-verify' ? { ...task, stepId: 'step-ghost' } : task,
          ),
        },
      }));
      const result = await settle({ featureId: STREAM, capsuleVersion: 10, batchId: 'batch-ghost', claims: [passingClaim()] });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.code).toBe('CAPSULE_UNRESOLVED');
        expect(result.error.message).toContain('step-ghost');
      }
      expect(await settledRows()).toEqual([]);
    });

    it('Settle_APreparedCapsuleThatDoesNotResolve_IsRefusedSeparately', async () => {
      await seedDamagedCustody(11, (capsule) => ({
        ...capsule,
        graph: { ...capsule.graph, dependencies: [{ from: 'task-verify', to: 'task-ghost' }] },
      }));
      const result = await settle({ featureId: STREAM, capsuleVersion: 11, batchId: 'batch-dangling', claims: [passingClaim()] });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.code).toBe('CAPSULE_UNRESOLVED');
        expect(result.error.message).toContain('task-ghost');
      }
      expect(await settledRows()).toEqual([]);
    });

    it('Settle_ASubmittedCapsuleTheContractRejects_RefusesBeforeAnyEffect', async () => {
      const base = baseValidCapsule();
      const result = await settle({
        featureId: STREAM,
        capsule: { ...base, authority: { ...base.authority, invariants: [] } },
        batchId: 'batch-invalid',
        claims: [passingClaim()],
      });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.code).toBe('CAPSULE_INVALID');
      expect(await settledRows()).toEqual([]);
    });
  });

  describe('the settlement key is the batch identity', () => {
    /**
     * A harness that timed out can recover the first verdict from the batch alone. A durable
     * replay returns the receipt and writes no new evidence or run bundle.
     */
    it('Settle_ARetryOfTheSameBatch_ReturnsThePersistedVerdictAndAppendsNothing', async () => {
      const args = { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-replay', claims: [passingClaim()] };
      const first = receiptOf(await settle(args));
      const afterFirst = await bundleBlobCount();
      expect(afterFirst).toBeGreaterThan(seededBlobs);

      const replayed = receiptOf(await settle(args));
      expect(replayed).toEqual(first);
      expect(await settledRows()).toHaveLength(1);
      expect(await bundleBlobCount()).toBe(afterFirst);
    });

    /**
     * Key order depends on the serializer. Two encodings of one batch must be one request, or a
     * serialized retry gets a refusal as a conflict.
     */
    it('Settle_TheSameBatchWithFieldsInAnotherKeyOrder_IsTheSameRequest', async () => {
      const first = receiptOf(
        await settle({
          featureId: STREAM,
          capsuleVersion: 7,
          batchId: 'batch-key-order',
          claims: [{ taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] }],
        }),
      );
      const second = receiptOf(
        await settle({
          featureId: STREAM,
          capsuleVersion: 7,
          batchId: 'batch-key-order',
          claims: [{ taskId: 'task-verify', fields: { worktreePath: worktreeOf('task-verify'), passed: true }, evidence: [] }],
        }),
      );
      expect(second).toEqual(first);
      expect(await settledRows()).toHaveLength(1);
    });

    /**
     * A conflicting replay leaves the first settlement and its bundle custody unchanged.
     */
    it('Settle_DifferentClaimsUnderASettledBatch_AreRefusedBeforeAnyEffect', async () => {
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-collide', claims: [passingClaim()] });
      const afterFirst = await bundleBlobCount();
      const second = await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-collide', claims: [failingClaim()] });
      expect(second.success).toBe(false);
      if (!second.success) {
        expect(second.error.code).toBe('OPERATION_DIGEST_MISMATCH');
        expect(second.error.message).toContain('batch-collide');
      }
      expect(await settledRows()).toHaveLength(1);
      expect(await bundleBlobCount()).toBe(afterFirst);
    });

    /**
     * After a rejection, the correction goes back under the same capsule as a new batch. The batch
     * identity is not part of the capsule, so a correction needs no new compilation.
     */
    it('Settle_ACorrectedBatchUnderTheSamePinnedCapsule_SettlesAsANewBatch', async () => {
      const rejected = receiptOf(
        await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-first-attempt', claims: [failingClaim()] }),
      );
      expect(rejected.outcome).toBe('rejected');

      const corrected = receiptOf(
        await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-second-attempt', claims: [passingClaim()] }),
      );
      expect(corrected.outcome).toBe('settled');
      expect(corrected.operationId).not.toBe(rejected.operationId);

      const rows = await settledRows();
      expect(rows.map((r) => ExecutionSettledData.parse(r.data).outcome)).toEqual(['rejected', 'settled']);
    });

    /**
     * The key holds the batch id and the capsule version. A batch id on a recompiled capsule names
     * other terms, so the old verdict cannot answer it.
     */
    it('Settle_TheSameBatchIdUnderAnotherCapsuleVersion_IsAnotherSettlement', async () => {
      const v7 = receiptOf(
        await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-reused', claims: [passingClaim()] }),
      );
      await seedPrepared(withVersion(baseValidCapsule(), 8));
      const v8 = receiptOf(
        await settle({ featureId: STREAM, capsuleVersion: 8, batchId: 'batch-reused', claims: [passingClaim()] }),
      );
      expect(v8.operationId).not.toBe(v7.operationId);
      expect(await settledRows()).toHaveLength(2);
    });

    /**
     * Concurrent retries share one settlement and one verifier segment. Only the successful
     * operation publishes evidence, a segment bundle, and a settlement bundle.
     */
    it('Settle_ConcurrentSubmissionsOfOneBatch_AdjudicateOnce', async () => {
      const args = { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-race', claims: [passingClaim()] };
      const [a, b] = await Promise.all([settle(args), settle(args)]);
      expect(receiptOf(b)).toEqual(receiptOf(a));
      expect(await settledRows()).toHaveLength(1);
      expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
      expect(await bundleBlobCount()).toBe(seededBlobs + 6);
    });

    it('Settle_TheReceiptOperationId_IsDerivedFromTheBatchIdentity', async () => {
      const receipt = receiptOf(
        await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-derived', claims: [passingClaim()] }),
      );
      expect(receipt.operationId).toMatch(/^settle:[0-9a-f]{64}$/);
      const rows = await settledRows();
      expect(ExecutionSettledData.parse(rows[0]?.data).operationId).toBe(receipt.operationId);
    });

    it('Settle_NoBatchId_IsRefusedBeforeAnyEffect', async () => {
      const result = await settle({ featureId: STREAM, capsuleVersion: 7, claims: [passingClaim()] });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.code).toBe('INVALID_INPUT');
        expect(result.error.message).toContain('batchId');
      }
      expect(await settledRows()).toEqual([]);
    });

    /**
     * A caller id adds a second key, so the same batch under two caller ids can adjudicate twice.
     * Dispatch and the leaf compile of the executor parse this strict schema before the handler
     * runs, so the refusal is in the schema.
     */
    it('Settle_ACallerOperationId_IsRefusedByTheRegisteredSchema', () => {
      const declaration = settleActions.find((action) => action.name === 'settle');
      expect(declaration).toBeDefined();
      const args = {
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-with-op',
        claims: [passingClaim()],
      };
      expect(declaration?.schema.safeParse(args).success).toBe(true);
      expect(declaration?.schema.safeParse({ ...args, operationId: 'op-caller' }).success).toBe(false);
    });
  });

  it('Settle_TwoSpellingsOfTheSubjectThatDisagree_AreRefused', async () => {
    const result = await settle({
      featureId: STREAM,
      streamId: 'feat-other',
      capsuleVersion: 7,
      batchId: 'batch-spellings',
      claims: [passingClaim()],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe('INVALID_INPUT');
  });

  /**
   * The test covers each reserved stream, so a new member also gets the check. The refusal
   * keeps settlement records off the reserved streams.
   */
  it.each([...INFRA_STREAM_IDS])(
    'Settle_AReservedInfrastructureStream_IsRefused_%s',
    async (reserved) => {
      const result = await settle({ featureId: reserved, capsuleVersion: 7, batchId: 'batch-reserved', claims: [passingClaim()] });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.message).toContain('reserved infrastructure stream');
      expect(await settledRows()).toEqual([]);
    },
  );

  it('Settle_NoSubject_IsRefused', async () => {
    const result = await settle({ capsuleVersion: 7, batchId: 'batch-no-subject', claims: [passingClaim()] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe('INVALID_INPUT');
  });

  it('Settle_AMalformedClaim_IsRefusedWithoutAdjudicating', async () => {
    const result = await settle({
      featureId: STREAM,
      capsuleVersion: 7,
      batchId: 'batch-malformed',
      claims: [{ fields: { passed: true } }],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.message).toContain('taskId');
    expect(await settledRows()).toEqual([]);
  });

  /**
   * The handler reads the tail inside the write lock. Thus the tail is the sequence of the record,
   * above the rows of the verified segments, not the tail when the transaction opened.
   */
  it('Settle_TheTailSequence_IsTheRecordThisCallAppended', async () => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-tail', claims: [passingClaim()] }),
    );
    const events = await store.query(STREAM);
    const settled = events.find((e) => e.type === 'execution.settled');
    const completion = events.find((e) => e.type === 'task.completed');
    expect(settled?.sequence).toBe(receipt.tailSequence);
    expect(completion?.sequence).toBeLessThan(receipt.tailSequence);
  });
});

/**
 * Adjudication says if the capsule admits the claims, not if the work is done. The task-completion
 * segment of the executor says that. It runs for each accepted task, against the worktree in the
 * claim, under the tier that the capsule froze. These tests cover the record, operations, and
 * provenance of that run, the completion fact, a halted segment, and the cases where nothing runs.
 */
describe('settle — the verification a settled batch runs', () => {
  /**
   * The payload comes from the leaf. The claim goes in as the completion result, so the fact holds
   * the worktree as on the primitive path. Nothing on the claim can make the fact read verified.
   */
  it('Settle_ASettledBatch_LeavesOneCompletionPerAcceptedTask_FromTheCompletionLeaf', async () => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-facts', claims: [passingClaim()] }),
    );
    expect(receipt.outcome).toBe('settled');
    const rows = await completionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data).toEqual({
      taskId: 'task-verify',
      verified: false,
      worktreePath: worktreeOf('task-verify'),
      commit: await taskCommit('task-verify'),
    });
  });

  /**
   * The record names the capsule as the source of the tier. The segment operation id comes from
   * the batch and the task, so a resubmission finds it, and the receipt names it. The completion
   * lands under the terminal leaf of the segment, not under the settlement dispatch.
   */
  it('Settle_TheVerification_IsTheExecutorsOwnSegment', async () => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-segment', claims: [passingClaim()] }),
    );
    const records = await rowsOf(INTENT_EXECUTED_EVENT);
    expect(records).toHaveLength(1);
    const record = records[0]?.data as Record<string, unknown>;
    expect(record.intent).toBe('task-completion');
    expect(record.outcome).toBe('committed');
    expect(record.steering).toEqual({ riskTier: 'low', boundaryTouching: false, source: 'capsule' });
    expect(receipt.verification).toEqual([
      expect.objectContaining({
        taskId: 'task-verify',
        outcome: 'verified',
        operationId: expect.stringMatching(/^settle-task:[0-9a-f]{64}$/),
      }),
    ]);
    expect(record.operationId).toBe(receipt.verification?.[0]?.operationId);
    expect(receipt.verification?.[0], 'a segment whose gate rows carry no mark gives no qualifier').not.toHaveProperty(
      'qualifiers',
    );
    const completion = (await completionRows())[0];
    expect(completion?.operationId).toBe(`${String(record.operationId)}:leaf-4:task_complete`);
  });

  /** A verifier leaf records its evidence and signal under its derived segment operation. */
  it('Settle_TheGateRows_AreTheEvidenceTheSegmentLeaves', async () => {
    receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-gate-rows', claims: [passingClaim()] }),
    );
    const evidence = (await rowsOf('admission.evidence-recorded')).filter(
      (e) => (e.data as { evidence?: { requirementId?: string } }).evidence?.requirementId === 'verification-ladder:mock-boundary',
    );
    const signals = (await rowsOf('gate.executed')).filter(
      (e) => (e.data as { gateName?: string }).gateName === 'mock-boundary',
    );
    expect(evidence).toHaveLength(1);
    expect(signals).toHaveLength(1);
    expect(evidence[0]?.operationId).toMatch(/^settle-task:[0-9a-f]{64}:leaf-1:check_mock_boundary$/);
    expect(signals[0]?.operationId).toBe(evidence[0]?.operationId);
  });

  /**
   * A degraded static-analysis pass in the segment marks the receipt trace with the gate, each advisory check and its
   * cause. The leaf writes its row through the real gate runner and the real carrier mapping. The policy skip of the
   * mock-boundary leaf gives no qualifier, because the capsule terms exclude that gate at the low tier. The bundle copy
   * keeps the keys of its strict schema, so the bundle decodes strictly and holds no qualifier.
   * @kill-seam: the bundle copy of a trace in src/verbs/settle/handler.ts, and the qualifier reader of the leaf gate rows
   */
  it('Settle_ADegradedGateLeaf_MarksTheReceiptTraceAndKeepsTheBundleShape', async () => {
    const advisorySkips = [
      { name: 'Import boundaries', cause: 'missing-tool' as const, detail: 'no node_modules/.bin/depcruise in the repository' },
    ];
    const degradedStaticAnalysis: LeafHandler = async (args, leafStateDir, ctx) => {
      await seedStaticAnalysisVerdict(store, {
        streamId: STREAM,
        taskId: String(args.taskId),
        stateDir,
        phaseAttemptId,
        outcome: { status: 'pass', advisorySkips },
        worktreePath: worktreeOf(String(args.taskId)),
      });
      return liveHandler('check_mock_boundary')(args, leafStateDir, ctx);
    };

    const receipt = receiptOf(
      await settle(
        { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-degraded', claims: [passingClaim()] },
        { check_mock_boundary: degradedStaticAnalysis },
      ),
    );

    expect(receipt.outcome).toBe('settled');
    expect(receipt.verification).toEqual([
      expect.objectContaining({
        taskId: 'task-verify',
        outcome: 'verified',
        qualifiers: [
          {
            gate: 'static-analysis',
            mark: 'degraded',
            advisorySkips: [{ name: 'Import boundaries', cause: 'missing-tool' }],
          },
        ],
      }),
    ]);
    const mockBoundaryRows = (await rowsOf('gate.executed')).filter(
      (row) => (row.data as { gateName?: string }).gateName === 'mock-boundary',
    );
    expect(mockBoundaryRows.map((row) => (row.data as { details?: unknown }).details)).toEqual([
      expect.objectContaining({ skipped: true, discriminant: SKIPPED_BY_POLICY }),
    ]);

    const bundle = await bundleOf(receipt);
    expect(bundle.verification).toEqual([
      expect.objectContaining({ taskId: 'task-verify', outcome: 'verified' }),
    ]);
    expect(bundle.verification?.[0]).not.toHaveProperty('qualifiers');
    expect(Object.keys(bundle.verification?.[0] ?? {}).sort()).toEqual(['bundleRefs', 'coordinate', 'operationId', 'outcome', 'taskId', 'treeCommit']);

    const tail = (await store.query(STREAM)).length;
    expect(
      receiptOf(
        await settle(
          { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-degraded', claims: [passingClaim()] },
          { check_mock_boundary: degradedStaticAnalysis },
        ),
      ),
    ).toEqual(receipt);
    expect(await store.query(STREAM)).toHaveLength(tail);
  });

  /**
   * A gate row in the segment that declares a skip marks the trace as skipped with its cause.
   * An example is the probe skip of a task with no new tests at the low tier.
   */
  it('Settle_ASkippedGateRowInTheSegment_MarksTheTraceAsSkipped', async () => {
    const probeSkip: LeafHandler = async (args, leafStateDir, ctx) => {
      const taskId = String(args.taskId);
      const subject = await isolatedSync(() => selectSubject(
        { gateClass: 'test-adequacy', featureId: STREAM, taskId, baseRef: 'main', repoRoot: stateDir },
        phaseAttemptId,
      ));
      const operator = mintDispatchContext(
        undefined,
        snapshotCallerAuthorization(deriveLocalOperatorIdentity('/remit/settle-probe-skip'), undefined),
      );
      await runWithDispatchContext(operator, () =>
        runGate(
          {
            streamId: STREAM,
            gateClass: 'test-adequacy',
            phaseAttemptId,
            requirementId: ladderRequirementId('test-adequacy'),
            subject,
            providerInput: { featureId: STREAM, taskId, baseRef: 'main' },
          },
          {
            eventStore: store,
            artifactStore: evidenceArtifactStore(stateDir),
            executeProvider: async () => ({
              success: true,
              data: {
                passed: true,
                skipped: true,
                disposition: 'advisory-skip',
                verdict: 'indeterminate',
                completeness: 'complete',
                discriminant: 'no-new-tests',
                reason: 'the task changed no test file',
                redObserved: false,
                restoredClean: true,
                probedTests: [],
              },
            }),
          },
        ),
      );
      return liveHandler('check_mock_boundary')(args, leafStateDir, ctx);
    };

    const receipt = receiptOf(
      await settle(
        { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-probe-skip', claims: [passingClaim()] },
        { check_mock_boundary: probeSkip },
      ),
    );

    expect(receipt.verification).toEqual([
      expect.objectContaining({
        taskId: 'task-verify',
        outcome: 'verified',
        qualifiers: [
          { gate: 'test-adequacy', mark: 'skipped', discriminant: 'no-new-tests', reason: 'the task changed no test file' },
        ],
      }),
    ]);
  });

  it('Settle_ARejectedBatch_VerifiesNothingAndLeavesNoCompletion', async () => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-rejected', claims: [failingClaim()] }),
    );
    expect(receipt.outcome).toBe('rejected');
    expect(receipt.verification).toEqual([]);
    expect(await settledRows()).toHaveLength(1);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await completionRows()).toEqual([]);
  });

  /**
   * The deviation is inside the envelope, so the batch is held, not refused. A held batch says only
   * that the capsule admits the claim. Verification waits for the decision.
   */
  it('Settle_AHeldBatch_VerifiesNothingAndLeavesNoCompletion', async () => {
    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-held',
        claims: [passingClaim()],
        deviations: [{ deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' }],
      }),
    );
    expect(receipt.outcome).toBe('deviation-pending');
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(receipt.verification).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await completionRows()).toEqual([]);
  });

  /**
   * The seeded gate does not cover this task, so its gate leaf refuses and the segment halts.
   * The batch needs a correction, and a finding names the halt. The segment record agrees, and the
   * settlement record holds the outcome and the finding count.
   */
  it('Settle_ATaskWhoseSegmentHalts_IsAFindingAndTheBatchNeedsACorrection', async () => {
    await seedPrepared(capsuleWithTask('task-unverified', 12));
    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 12,
        batchId: 'batch-halt',
        claims: [{ taskId: 'task-unverified', fields: { passed: true, worktreePath: worktreeOf('task-unverified') }, evidence: [] }],
      }),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.findings.map((f) => [f.kind, f.subject, f.at])).toEqual([
      ['verification-failed', 'task-unverified', 'claims[0]'],
    ]);
    expect(receipt.findings[0]?.message).toContain('check_static_analysis');
    expect(receipt.verification).toEqual([
      expect.objectContaining({ taskId: 'task-unverified', outcome: 'failed', failedLeaf: 'check_static_analysis' }),
    ]);
    const records = await rowsOf(INTENT_EXECUTED_EVENT);
    expect(records.map((r) => (r.data as { outcome: string }).outcome)).toEqual(['failed']);
    expect(await completionRows()).toEqual([]);
    const [row] = await settledRows();
    expect(ExecutionSettledData.parse(row?.data).outcome).toBe('corrective-capsule');
    expect(ExecutionSettledData.parse(row?.data).findingCounts).toEqual([{ kind: 'verification-failed', count: 1 }]);
    expect(ExecutionSettledData.parse(row?.data).adjudicated.verification).toBe(1);
  });

  /**
   * The capsule requires two tasks. The gate of one is seeded and the other has none, so one segment
   * commits and one halts. The batch needs a correction, and the task that passed is complete. The
   * receipt, the settlement record and the bundle agree, and a retry returns the same receipt.
   */
  it('Settle_ABatchWithOnePassingAndOneHaltedTask_NeedsACorrectionAndCompletesThePassingTask', async () => {
    const capsule = capsuleWithTask('task-unverified', 14);
    await seedPrepared({
      ...capsule,
      settlementContract: { ...capsule.settlementContract, requiredResults: ['task-unverified', 'task-verify'] },
    });
    const args = {
      featureId: STREAM,
      capsuleVersion: 14,
      batchId: 'batch-partial',
      claims: [
        passingClaim(),
        { taskId: 'task-unverified', fields: { passed: true, worktreePath: worktreeOf('task-unverified') }, evidence: [] },
      ],
    };
    const receipt = receiptOf(await settle(args));
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(receipt.findings.map((f) => [f.kind, f.subject, f.at])).toEqual([
      ['verification-failed', 'task-unverified', 'claims[1]'],
    ]);
    expect(receipt.verification?.map((trace) => [trace.taskId, trace.outcome])).toEqual([
      ['task-verify', 'verified'],
      ['task-unverified', 'failed'],
    ]);
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify']);

    const [row] = await settledRows();
    const record = ExecutionSettledData.parse(row?.data);
    expect(record.outcome).toBe('corrective-capsule');
    expect(record.acceptedTasks).toEqual(['task-verify']);
    expect(record.findingCounts).toEqual([{ kind: 'verification-failed', count: 1 }]);
    expect(record.adjudicated.verification).toBe(2);
    const digest = record.bundleRefs[0]?.digest;
    if (digest === undefined) throw new Error('the settlement record references no bundle');
    const bundle = decodeSettlementBundle(await store.bundleStore.resolve(digest));
    expect(bundle.outcome).toBe('corrective-capsule');
    expect(bundle.acceptedTasks).toEqual(['task-verify']);

    const tail = (await store.query(STREAM)).length;
    expect(receiptOf(await settle(args))).toEqual(receipt);
    expect(await store.query(STREAM)).toHaveLength(tail);
  });

  /**
   * The capsule requires two tasks, and the segment of one halts. The receipt names that task as
   * unresolved, with the halted leaf and the operation id of its verification trace. The
   * settlement record names the task and the cause alone. The task that passed is in neither
   * list, and a retry returns the same list.
   */
  it('Settle_ABatchWithOnePassingAndOneHaltedTask_NamesTheUnresolvedTaskOnTheReceiptAndTheRecord', async () => {
    const capsule = capsuleWithTask('task-unverified', 15);
    await seedPrepared({
      ...capsule,
      settlementContract: { ...capsule.settlementContract, requiredResults: ['task-unverified', 'task-verify'] },
    });
    const args = {
      featureId: STREAM,
      capsuleVersion: 15,
      batchId: 'batch-unresolved',
      claims: [
        passingClaim(),
        { taskId: 'task-unverified', fields: { passed: true, worktreePath: worktreeOf('task-unverified') }, evidence: [] },
      ],
    };
    const receipt = receiptOf(await settle(args));
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    const halted = receipt.verification?.find((trace) => trace.taskId === 'task-unverified');
    expect(halted?.operationId).toMatch(/^settle-task:[0-9a-f]{64}$/);
    expect(receipt.unresolved).toStrictEqual([
      {
        taskId: 'task-unverified',
        cause: 'verification-failed',
        failedLeaf: 'check_static_analysis',
        operationId: halted?.operationId,
      },
    ]);

    const rows = await settledRows();
    expect(rows).toHaveLength(1);
    const record = ExecutionSettledData.parse(rows[0]?.data);
    expect(record.outcome).toBe('corrective-capsule');
    expect(record.acceptedTasks).toEqual(['task-verify']);
    expect(record.unresolvedTasks).toStrictEqual([{ taskId: 'task-unverified', cause: 'verification-failed' }]);

    const tail = (await store.query(STREAM)).length;
    const again = receiptOf(await settle(args));
    expect(again.unresolved).toStrictEqual(receipt.unresolved);
    expect(again).toEqual(receipt);
    expect(await store.query(STREAM)).toHaveLength(tail);
  });

  /**
   * Both task trees fail static analysis. The caller claims the later task id first.
   * The findings keep the order of the claims. The list of the receipt and the list of the record
   * are sorted by task id. Each entry of the receipt names the operation of its own task.
   */
  it('Settle_TwoHaltedTasksClaimedInReverseOrder_AreNamedInTaskIdOrder', async () => {
    const first = capsuleWithTask('task-zeta', 16);
    await seedPrepared({
      ...first,
      graph: { ...first.graph, tasks: [...first.graph.tasks, { taskId: 'task-alpha', title: 'also task-alpha' }] },
      contracts: {
        ...first.contracts,
        taskResults: { ...first.contracts.taskResults, 'task-alpha': first.contracts.taskResults['task-zeta'] ?? [] },
      },
      settlementContract: {
        requiredResults: ['task-zeta', 'task-alpha'],
        taskVerification: {
          ...first.settlementContract.taskVerification,
          'task-alpha': { riskTier: 'low', boundaryTouching: false, baseRef: 'feature/capsule-corpus' },
        },
      },
    });
    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 16,
        batchId: 'batch-two-halts',
        claims: ['task-zeta', 'task-alpha'].map((taskId) => ({
          taskId,
          fields: { passed: true, worktreePath: worktreeOf(taskId) },
          evidence: [],
        })),
      }),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.findings.map((finding) => finding.subject)).toEqual(['task-zeta', 'task-alpha']);
    expect(receipt.unresolved?.map((task) => [task.taskId, task.cause, task.failedLeaf])).toEqual([
      ['task-alpha', 'verification-failed', 'check_static_analysis'],
      ['task-zeta', 'verification-failed', 'check_static_analysis'],
    ]);
    const operationOf = (taskId: string): string | undefined =>
      receipt.verification?.find((trace) => trace.taskId === taskId)?.operationId;
    expect(operationOf('task-alpha')).toMatch(/^settle-task:[0-9a-f]{64}$/);
    expect(operationOf('task-zeta')).toMatch(/^settle-task:[0-9a-f]{64}$/);
    expect(operationOf('task-alpha')).not.toBe(operationOf('task-zeta'));
    expect(receipt.unresolved?.map((task) => task.operationId)).toEqual([
      operationOf('task-alpha'),
      operationOf('task-zeta'),
    ]);

    const record = ExecutionSettledData.parse((await settledRows())[0]?.data);
    expect(record.unresolvedTasks).toStrictEqual([
      { taskId: 'task-alpha', cause: 'verification-failed' },
      { taskId: 'task-zeta', cause: 'verification-failed' },
    ]);
  });

  /**
   * The unresolved list is the work that a correction claims, so only a batch that needs a
   * correction has one. A settled batch leaves no task unresolved. A rejected batch and a held
   * batch were not verified. The receipt and the record of each carry no list, not an empty one.
   */
  it.each([
    ['settled', () => ({ claims: [passingClaim()] })],
    ['rejected', () => ({ claims: [{ ...passingClaim(), evidence: [{ kind: 'test', ref: 'missing-verifier-output' }] }] })],
    [
      'deviation-pending',
      () => ({
        claims: [passingClaim()],
        deviations: [{ deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' }],
      }),
    ],
  ])('Settle_ABatchWithTheOutcome_%s_NamesNoUnresolvedTask', async (outcome, batch) => {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: `batch-${outcome}`, ...batch() }),
    );
    expect(receipt.outcome).toBe(outcome);
    expect(receipt).not.toHaveProperty('unresolved');
    const rows = await settledRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data).not.toHaveProperty('unresolvedTasks');
    expect(ExecutionSettledData.parse(rows[0]?.data).outcome).toBe(outcome);
  });

  /**
   * A completion row without a successful verifier segment cannot establish standing.
   */
  it('Settle_ACompletionWithoutVerifierCustody_RequiresVerification', async () => {
    await store.append(STREAM, { type: 'task.completed', data: { taskId: 'task-verify', verified: false } });
    const before = await completionRows();
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-again', claims: [passingClaim()] }),
    );
    expect(receipt.outcome).toBe('settled');
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(receipt.verification).toEqual([expect.objectContaining({ taskId: 'task-verify', outcome: 'verified' })]);
    expect(await completionRows()).toHaveLength(before.length + 1);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
  });

  it('Settle_AReplay_RunsNoSecondVerification', async () => {
    const args = { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-replay-facts', claims: [passingClaim()] };
    const first = receiptOf(await settle(args));
    const again = receiptOf(await settle(args));
    expect(again).toEqual(first);
    expect(await completionRows()).toHaveLength(1);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
  });

  /**
   * The result shape of the capsule makes `worktreePath` optional, but the segment needs it. The
   * refusal runs nothing, puts nothing in custody, and takes no claim. Thus the corrected claim
   * goes back under the same batch id and gets a new adjudication.
   */
  it('Settle_AClaimTheSegmentCannotBeCompiledFrom_IsRefusedBeforeAnyEffect', async () => {
    const blobs = await bundleBlobCount();
    const refused = await settle({
      featureId: STREAM,
      capsuleVersion: 7,
      batchId: 'batch-unbuildable',
      claims: [{ taskId: 'task-verify', fields: { passed: true }, evidence: [] }],
    });
    expect(refused.success).toBe(false);
    expect(refused.error?.code).toBe('INVALID_INPUT');
    expect(refused.error?.message).toContain('task-verify');
    expect(refused.error?.message).toContain('worktreePath');
    expect(await settledRows()).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await bundleBlobCount()).toBe(blobs);

    const corrected = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-unbuildable', claims: [passingClaim()] }),
    );
    expect(corrected.outcome).toBe('settled');
    expect(await completionRows()).toHaveLength(1);
  });

  /**
   * The base capsule admits the `test` kind, but the reference names no recorded row. The shape
   * pass rejects the claim, so no verification runs for it.
   */
  it('Settle_ACitedReferenceThatDoesNotResolve_IsInadmissible_AndNothingRuns', async () => {
    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-dangling-evidence',
        claims: [{ ...passingClaim(), evidence: [{ kind: 'test', ref: 'evidence:nowhere' }] }],
      }),
    );
    expect(receipt.outcome).toBe('rejected');
    expect(receipt.findings.map((f) => [f.kind, f.subject, f.at])).toEqual([
      ['inadmissible-evidence', 'evidence:nowhere', 'claims[0].evidence[0].ref'],
    ]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await completionRows()).toEqual([]);
  });

  /**
   * The reference must name a recorded row for the ladder requirement of the cited kind, on this
   * stream. The test seeds the row as the gate runner records it. The same row cited under another
   * kind is not evidence of that kind.
   */
  it('Settle_ACitedReferenceToARecordedRow_Resolves', async () => {
    const evidenceId = await seedGateEvidence(store, {
      streamId: STREAM,
      requirementId: ladderRequirementId('test'),
      phaseAttemptId,
    });
    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-cited',
        claims: [{ ...passingClaim(), evidence: [{ kind: 'test', ref: evidenceId }] }],
      }),
    );
    expect(receipt.outcome).toBe('settled');
    expect(receipt.adjudicated.evidence).toBe(1);
    const miscited = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-miscited',
        claims: [{ ...passingClaim(), evidence: [{ kind: 'diff', ref: evidenceId }] }],
      }),
    );
    expect(miscited.outcome).toBe('rejected');
    expect(miscited.findings.map((f) => f.at)).toEqual(['claims[0].evidence[0].ref']);
  });

  /**
   * The rule: a superseded or a failing cited record resolves. Its source is a recommendation of the verification
   * review, adopted on 2026-10-20, and not a recorded decision.
   * Settlement resolves a cited record by its id, the requirement of the cited kind and its blobs. It reads neither
   * the verdict nor supersession, because the segment runs each gate again. The reader of `task_complete` selects the
   * active record on its own, so its selection does not change this resolution.
   *
   * Two runs of the gate runner for one task chain in the active phase attempt: a pass, then a fail that supersedes it.
   * The capsule admits the `static-analysis` kind, as a prepared capsule admits each ladder gate class.
   */
  it('Settle_ACitedSupersededOrFailingRecord_StillResolves', async () => {
    const base = baseValidCapsule();
    const evidenceKinds = [...base.contracts.evidenceKinds, 'static-analysis'];
    await seedPrepared(withVersion({ ...base, contracts: { ...base.contracts, evidenceKinds } }, 8));
    const seed = { streamId: STREAM, taskId: 'task-cited', stateDir, phaseAttemptId } as const;
    const supersededId = await seedStaticAnalysisVerdict(store, seed);
    const failingId = await seedStaticAnalysisVerdict(store, { ...seed, verdict: 'fail' });
    const recorded = await readGateEvidenceRecords(store, STREAM);
    expect(recorded.get(failingId)?.supersedesEvidenceId).toBe(supersededId);
    expect(recorded.get(failingId)?.evidence.verdict).toBe('fail');
    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 8,
        batchId: 'batch-cited-history',
        claims: [
          {
            ...passingClaim(),
            evidence: [
              { kind: 'static-analysis', ref: supersededId },
              { kind: 'static-analysis', ref: failingId },
            ],
          },
        ],
      }),
    );
    expect(receipt.findings).toEqual([]);
    expect(receipt.outcome).toBe('settled');
    expect(receipt.adjudicated.evidence).toBe(2);
  });

  /**
   * A capsule with a result shape for a task but no verification terms cannot apply. Settle does
   * not infer the tier, because the tier chooses the gates.
   */
  it('Settle_ACapsuleWithNoVerificationTerms_IsRefusedAsUnresolved', async () => {
    await seedDamagedCustody(13, (capsule) => ({
      ...capsule,
      settlementContract: { requiredResults: ['task-verify'] },
    }));
    const result = await settle({ featureId: STREAM, capsuleVersion: 13, batchId: 'batch-untermed', claims: [passingClaim()] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.code).toBe('CAPSULE_UNRESOLVED');
      expect(result.error.message).toContain('task-verify');
    }
    expect(await settledRows()).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
  });

  /** The order is the leaf fact, then the segment record, then the settlement record that reads it. */
  it('Settle_TheRecord_FollowsTheSegmentsItVerified', async () => {
    receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-order', claims: [passingClaim()] }),
    );
    const events = await store.query(STREAM);
    const sequenceOf = (type: string): number => events.find((e) => e.type === type)?.sequence ?? Number.NaN;
    expect(sequenceOf('task.completed')).toBeLessThan(sequenceOf(INTENT_EXECUTED_EVENT));
    expect(sequenceOf(INTENT_EXECUTED_EVENT)).toBeLessThan(sequenceOf('execution.settled'));
  });

  /** A failed terminal acknowledgement cannot establish an accepted settlement. */
  it('Settle_ASegmentThatHaltsAfterTheCompletionFact_LeavesNoSettlement', async () => {
    const appendsThenFails: LeafHandler = async (leafArgs, leafStateDir, ctx) => {
      const appended = await liveHandler('task_complete')(leafArgs, leafStateDir, ctx);
      expect(appended.success).toBe(true);
      return { success: false, error: { code: 'COMPLETE_FAILED', message: 'the completion acknowledgement failed' } };
    };
    const result = await settle(
      { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-halts-after-the-fact', claims: [passingClaim()] },
      { task_complete: appendsThenFails },
    );
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('INTENT_SEGMENT_FAILED');
    expect(result.error?.message).toContain('the completion acknowledgement failed');
    expect(result).not.toHaveProperty('data');
    const segments = (await rowsOf(INTENT_EXECUTED_EVENT)).map((row) => OrchestrateIntentExecutedData.parse(row.data));
    expect(segments.map((segment) => [segment.outcome, segment.failedLeaf])).toEqual([['failed', 'task_complete']]);
    expect(await completionRows()).toHaveLength(1);
    expect(await settledRows()).toEqual([]);
  });

  /** The segment still establishes its own proof when a bare completion row appears while it runs. */
  it('Settle_AConcurrentBareCompletion_DoesNotReplaceTheSegmentsProof', async () => {
    const completesFirst: LeafHandler = async (leafArgs, leafStateDir, ctx) => {
      const checked = await liveHandler('check_static_analysis')(leafArgs, leafStateDir, ctx);
      expect(checked.success).toBe(true);
      await store.append(STREAM, { type: 'task.completed', data: { taskId: leafArgs.taskId, verified: false } });
      return checked;
    };
    const receipt = receiptOf(
      await settle(
        { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-completed-meanwhile', claims: [passingClaim()] },
        { check_static_analysis: completesFirst },
      ),
    );
    expect(receipt.outcome).toBe('settled');
    const records = (await rowsOf(INTENT_EXECUTED_EVENT)).map((row) => OrchestrateIntentExecutedData.parse(row.data));
    expect(records.map((segment) => [segment.outcome, segment.failedLeaf])).toEqual([['committed', undefined]]);
    const completion = (await completionRows()).at(-1);
    expect(completion?.operationId).toBe(`${records[0]?.operationId}:leaf-4:task_complete`);
    expect(completion?.data.commit).toBe(await taskCommit('task-verify'));
    expect(receipt.verification).toEqual([expect.objectContaining({
      taskId: 'task-verify', outcome: 'verified', operationId: records[0]?.operationId,
    })]);
  });

  /**
   * The gate leaf returns success without the evidence and the rows that its contract promises, so
   * the segment halts on the contract. That halt is not a gate verdict, so the call is refused with
   * no verdict: no settlement row and no completion. The failed segment stays in custody. Submit
   * the claims under a new batch id to verify them. The refusal gives the stop rule.
   */
  it('Settle_AGateThatBreaksItsContract_IsRefusedWithNoVerdict', async () => {
    const breaksItsContract: LeafHandler = async () => ({ success: true, data: { passed: true } });
    const args = { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-broken-contract', claims: [passingClaim()] };

    const refused = await settle(args, { check_mock_boundary: breaksItsContract });
    expect(refused.success).toBe(false);
    expect(refused.error?.code).toBe('INTENT_EMISSION_CONTRACT_VIOLATED');
    expect(refused.error?.message).toContain('"task-verify"');
    expect(refused.error?.message).toContain("'check_mock_boundary'");
    expect(refused.error?.message).toContain('not a gate verdict');
    expect(refused.error?.message).toContain(
      'settle the claims once under a new batchId. If the same halt comes back, stop and report it to a person.',
    );
    expect(refused).not.toHaveProperty('data');
    expect(await settledRows()).toEqual([]);
    expect(await completionRows()).toEqual([]);
    const segments = (await rowsOf(INTENT_EXECUTED_EVENT)).map((row) => OrchestrateIntentExecutedData.parse(row.data));
    expect(segments.map((segment) => [segment.outcome, segment.failedLeaf])).toEqual([['failed', 'check_mock_boundary']]);

    const retried = await settle(args);
    expect(retried.success).toBe(false);
    expect(retried.error?.code).toBe('SEGMENT_INPUT_REFUSED');
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
    expect(await settledRows()).toEqual([]);

    const settled = receiptOf(await settle({ ...args, batchId: 'batch-broken-contract:again' }));
    expect(settled.outcome).toBe('settled');
    expect(settled.verification?.map((trace) => [trace.taskId, trace.outcome])).toEqual([['task-verify', 'verified']]);
    expect(await settledRows()).toHaveLength(1);
  });

  /**
   * A failed completion call leaves the batch without a verdict. A later batch can verify the
   * task once its completion leaf works.
   */
  it('Settle_AHaltOnALeafThatIsNotAGate_RequiresANewBatch', async () => {
    const refusesTheAppend: LeafHandler = async () => ({
      success: false,
      error: { code: 'COMPLETE_FAILED', message: 'the store refused the append' },
    });
    const args = { featureId: STREAM, capsuleVersion: 7, batchId: 'batch-not-a-gate', claims: [passingClaim()] };

    const refused = await settle(args, { task_complete: refusesTheAppend });
    expect(refused.success).toBe(false);
    expect(refused.error?.code).toBe('INTENT_SEGMENT_FAILED');
    expect(refused.error?.message).toContain("'task_complete'");
    expect(refused.error?.message).toContain('not a gate verdict');
    expect(refused.error?.message).toContain('If the same halt comes back, stop and report it to a person.');
    expect(refused.error?.message).toContain('the store refused the append');
    expect(await settledRows()).toEqual([]);
    expect(await completionRows()).toEqual([]);

    const replay = await settle(args);
    expect(replay.success).toBe(false);
    expect(replay.error?.code).toBe('INTENT_SEGMENT_FAILED');
    expect(await settledRows()).toEqual([]);
    const settled = receiptOf(await settle({ ...args, batchId: 'batch-not-a-gate:again' }));
    expect(settled.outcome).toBe('settled');
    expect(settled.verification).toEqual([expect.objectContaining({ taskId: 'task-verify', outcome: 'verified' })]);
    const rows = await settledRows();
    expect(rows).toHaveLength(1);
    expect(ExecutionSettledData.parse(rows[0]?.data).batchId).toBe('batch-not-a-gate:again');
  });

  /**
   * Each leaf of the shipped task-completion runbook has a class, and the class is `gate` exactly
   * when the registry declares the action a gate. The completion leaf is the one leaf that is not.
   */
  it('TaskCompletionLeafClasses_MatchTheGateDeclarationOfEachLeaf', () => {
    const shipped = ALL_RUNBOOKS.find((entry) => entry.id === 'task-completion');
    if (shipped === undefined) throw new Error('the task-completion runbook is missing');
    const classes: Readonly<Record<string, string>> = TASK_COMPLETION_LEAF_CLASSES;
    expect(Object.keys(classes).sort()).toEqual(shipped.steps.map((step) => step.action).sort());
    for (const step of shipped.steps) {
      const declared = findStepOrAction(step.tool, step.action);
      expect(declared, step.action).toBeDefined();
      expect([step.action, classes[step.action]]).toEqual([
        step.action,
        declared?.gate !== undefined ? 'gate' : 'completion',
      ]);
    }
    expect(Object.values(classes).filter((leafClass) => leafClass === 'completion')).toHaveLength(1);
  });
});
