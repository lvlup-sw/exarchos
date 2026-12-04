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

import { describe,it,expect,beforeEach,afterEach,vi } from 'vitest';

import type { RemitCapsuleV1 } from '../../../../src/contract/capsule/remit-capsule.js';
import { baseValidCapsule as corpusCapsule } from '../../../helpers/capsule/remit-capsule-fixtures.js';
import {
BUNDLE_REF_FIELD
} from '../../../../src/events/bundle/digest-references.js';
import {
DesignRevisedData,ExecutionSettledData,
OrchestrateIntentExecutedData
} from '../../../../src/events/schemas.js';
import { canonicalJson } from '../../../../src/contract/request-context.js';
import { settleActions } from '../../../../src/registry/actions/orchestrate/settle.js';
import { zodToJsonSchema } from '../../../../src/utils/json-schema.js';
import {
INTENT_EXECUTED_EVENT
} from '../../../../src/verbs/execute/executor.js';
import {
ladderRequirementId
} from '../../../../src/verbs/gates/durable-gate-producer.js';
import { builtInWorkflowAuthority } from '../../../../src/workflow/stages/authority.js';
import {
INCOMPLETE_CLAIM_STATUSES,
SETTLEMENT_OUTCOME_RULES
} from '../../../../src/verbs/settle/adjudicate.js';
import {
ClaimTraceSchema,
MAX_CLAIM_REASON_LENGTH,
MAX_RATIONALE_ENTRIES_PER_CLAIM,
MAX_RATIONALE_STATEMENT_LENGTH,
} from '../../../../src/verbs/settle/claim-codec.js';
import {
deviationIdOf
} from '../../../../src/verbs/settle/handler.js';
import { settlementClaimKey } from '../../../../src/verbs/settle/settlement-reads.js';
import { decodeSettlementBundle } from '../../../../src/verbs/settle/settlement-bundle.js';
import {
type SettlementReceipt
} from '../../../../src/verbs/settle/types.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { seedGateEvidence } from '../../../../tools/test-helpers/trusted-context.js';
import {
STREAM,
baseValidCapsule,
worktreeOf,stateDir,
store,phaseAttemptId,seedPassingStaticAnalysis,
seedPrepared,withBuiltInDelegatedDecisions,
openSeededStore,closeStore,
passingClaim,taskCommit,
settle,
receiptOf,
bundleBlobCount,
settledRows,
completionRows,
rowsOf,
capsuleWithTask,bundleOf,descriptionsIn
} from '../../../helpers/capsule/settle-handler-fixture.js';

beforeEach(() => openSeededStore());

afterEach(closeStore);

/**
 * A recorded completion satisfies a required result, so a correction claims only the tasks that
 * are not complete. The capsule of these tests requires `task-verify` and a second task. The
 * common setup seeds the gate of `task-verify`, and a test seeds the gate of the second task.
 *
 */
describe('settle — a required result that the stream shows complete', () => {
  const BOTH_VERSION = 40;
  const SECOND_TASK = 'task-second';
  const DEVIATION = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };

  function requiringBoth(capsuleVersion: number): RemitCapsuleV1 {
    const capsule = capsuleWithTask(SECOND_TASK, capsuleVersion);
    return {
      ...capsule,
      settlementContract: { ...capsule.settlementContract, requiredResults: [SECOND_TASK, 'task-verify'] },
    };
  }

  beforeEach(async () => {
    await seedPrepared(requiringBoth(BOTH_VERSION));
  });

  function secondClaim(): Record<string, unknown> {
    return { taskId: SECOND_TASK, fields: { passed: true, worktreePath: worktreeOf(SECOND_TASK) }, evidence: [] };
  }

  function batch(batchId: string, claims: readonly unknown[], capsuleVersion = BOTH_VERSION): Record<string, unknown> {
    return { featureId: STREAM, capsuleVersion, batchId, claims };
  }

  function findingsOf(receipt: SettlementReceipt): string[][] {
    return receipt.findings.map((finding) => [finding.kind, finding.subject, finding.at]);
  }

  function tracesOf(receipt: SettlementReceipt): string[][] {
    return (receipt.verification ?? []).map((trace) => [trace.taskId, trace.outcome]);
  }

  /**
   * The first batch claims both tasks. One segment commits and one halts, so the batch needs a
   * correction. The correction is a new batch on the same capsule that claims only the halted task.
   * It settles. The receipt, the record and the bundle show what satisfied the other requirement:
   * an `already-complete` trace. The verification count measures the new segment.
   */
  it('Settle_ACorrectionThatClaimsOnlyTheUnresolvedTask_Settles', async () => {
    const first = receiptOf(await settle(batch('batch-first', [passingClaim(), secondClaim()])));
    expect(first.outcome).toBe('corrective-capsule');
    expect(first.acceptedTasks).toEqual(['task-verify']);
    expect(findingsOf(first)).toEqual([['verification-failed', SECOND_TASK, 'claims[1]']]);
    expect(first.unresolved?.map((task) => task.taskId)).toEqual([SECOND_TASK]);

    await seedPassingStaticAnalysis(SECOND_TASK);
    const correction = batch('batch-correction', [secondClaim()]);
    const corrected = receiptOf(await settle(correction));
    expect(corrected.outcome).toBe('settled');
    expect(corrected).not.toHaveProperty('unresolved');
    expect(corrected.findings).toEqual([]);
    expect(corrected.acceptedTasks).toEqual([SECOND_TASK]);
    expect(corrected.capsule.capsuleVersion).toBe(BOTH_VERSION);
    expect(corrected.operationId).not.toBe(first.operationId);
    expect(corrected.verification).toEqual([
      { taskId: 'task-verify', outcome: 'already-complete' },
      expect.objectContaining({ taskId: SECOND_TASK, outcome: 'verified' }),
    ]);
    expect(corrected.adjudicated).toMatchObject({ claims: 1, requiredResults: 2, verification: 1 });
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify', SECOND_TASK]);

    const record = ExecutionSettledData.parse((await settledRows()).at(-1)?.data);
    expect(record).toMatchObject({
      batchId: 'batch-correction',
      outcome: 'settled',
      acceptedTasks: [SECOND_TASK],
      findingCounts: [],
    });
    expect(record.adjudicated).toMatchObject({ claims: 1, requiredResults: 2, verification: 1 });
    const bundle = await bundleOf(corrected);
    expect(bundle.claims.map((claim) => claim.taskId)).toEqual([SECOND_TASK]);
    expect(bundle.verification?.map((trace) => [trace.taskId, trace.outcome])).toEqual([
      ['task-verify', 'already-complete'],
      [SECOND_TASK, 'verified'],
    ]);

    const tail = (await store.query(STREAM)).length;
    expect(receiptOf(await settle(correction))).toEqual(corrected);
    expect(await store.query(STREAM)).toHaveLength(tail);
  });

  /**
   * The coordinator builds the correction from the first receipt alone. Each entry of its
   * `unresolved` list names a task to claim again, and the claims of the first batch give the
   * result fields. The correction settles. Each required task is then accepted by one of the two
   * batches and complete on the stream.
   */
  it('Settle_ACorrectionBuiltFromTheUnresolvedListOfTheFirstReceipt_Settles', async () => {
    const claimsByTask = new Map<string, Record<string, unknown>>([
      ['task-verify', passingClaim()],
      [SECOND_TASK, secondClaim()],
    ]);
    const first = receiptOf(await settle(batch('batch-from-the-list', [...claimsByTask.values()])));
    expect(first.outcome).toBe('corrective-capsule');
    expect(SETTLEMENT_OUTCOME_RULES[first.outcome].next).toContain('only the `unresolved` tasks');
    const unresolved = first.unresolved ?? [];
    expect(unresolved.map((entry) => [entry.taskId, entry.cause])).toEqual([[SECOND_TASK, 'verification-failed']]);

    await seedPassingStaticAnalysis(SECOND_TASK);
    const correction = unresolved.map((entry) => claimsByTask.get(entry.taskId));
    const corrected = receiptOf(await settle(batch('batch-from-the-list:correction', correction)));
    expect(corrected.outcome).toBe('settled');
    expect(corrected.acceptedTasks).toEqual(unresolved.map((entry) => entry.taskId));
    expect(corrected).not.toHaveProperty('unresolved');
    expect([...first.acceptedTasks, ...corrected.acceptedTasks].sort()).toEqual([SECOND_TASK, 'task-verify'].sort());
    expect((await completionRows()).map((row) => row.data.taskId).sort()).toEqual([SECOND_TASK, 'task-verify'].sort());
  });

  it('Settle_ATypedPartialBatch_DoesNotEstablishStandingForAnUnclaimedTask', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const receipt = receiptOf(await settle(batch('batch-omits-an-open-task', [secondClaim()])));
    expect(receipt.outcome).toBe('settled');
    expect(receipt.findings).toEqual([]);
    expect(receipt.acceptedTasks).toEqual([SECOND_TASK]);
    expect(tracesOf(receipt)).toEqual([[SECOND_TASK, 'verified']]);
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual([SECOND_TASK]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
    expect(receipt.phaseMove).toMatchObject({ kind: 'not-decided' });
  });

  /**
   * The stream shows both required tasks complete, so the batch has no open task to claim.
   * A batch with no claim is refused as invalid input in each spelling, also when it carries a
   * deviation. The refusal leaves no row, no blob and no claim.
   *
   * The message names the call that works in this state, which is a claim for a complete task with
   * its result fields. It says what a claim carries, and it names the call that decides a held
   * batch. The same batch id then carries a claim for a complete task and settles, with both
   * requirements already complete.
   */
  it('Settle_ASubmittedBatchWithNoClaim_IsRefusedAsInvalidInput', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    expect(receiptOf(await settle(batch('batch-initial', [passingClaim(), secondClaim()]))).outcome).toBe('settled');
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();

    const claimless: Record<string, unknown>[] = [{}, { claims: [] }, { claims: [], deviations: [DEVIATION] }];
    for (const body of claimless) {
      const result = await settle({ featureId: STREAM, capsuleVersion: BOTH_VERSION, batchId: 'batch-claimless', ...body });
      expect(result.success, JSON.stringify(body)).toBe(false);
      expect(result.error?.code).toBe('INVALID_INPUT');
      expect(result.error?.message).toContain('carries no claim');
      expect(result.error?.message).toContain('A claim carries the result fields of its task, or a status and a reason');
      expect(result.error?.message).toContain('claim one of them with its result fields');
      expect(result.error?.message).toContain('`already-complete`');
      expect(result.error?.message).toContain('send `decisions` only');
    }
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);

    const claimed = receiptOf(await settle(batch('batch-claimless', [secondClaim()])));
    expect(claimed.outcome).toBe('settled');
    expect(claimed.acceptedTasks).toEqual([SECOND_TASK]);
    expect(tracesOf(claimed)).toEqual([
      [SECOND_TASK, 'already-complete'],
      ['task-verify', 'already-complete'],
    ]);
  });

  /**
   * The two literals come from the build before a submitted batch needed a claim. That build
   * adjudicated a batch with no claim on the base capsule, and rejected it for the missing claim.
   * The claim, the record and the bundle are written by hand, in the shape that the build left.
   *
   * The retry finds the stored claim before the check for a claim, so it gets the stored receipt
   * and appends nothing. A batch with no claim under a new id is refused.
   */
  it('Settle_ABatchWithNoClaimRecordedBeforeTheChange_StillReplays', async () => {
    const EARLIER_BATCH = 'batch-claimless-earlier';
    const EARLIER_OPERATION = 'settle:8d4411f9b2f00542b3371426080ab61de21da668c7d3865aa59843f2d5902de0';
    const EARLIER_DIGEST = 'sha256:4bc6ffc4323bbed62ae3dbfa4526ea3756a01d500f10c9de649f80b242849ea0';
    const compiled = corpusCapsule().identity;
    const capsule = {
      workflowId: compiled.workflowId,
      definitionVersion: compiled.definitionVersion,
      designVersion: compiled.designVersion,
      capsuleVersion: 7,
      batchId: EARLIER_BATCH,
    };
    const message = 'settlement requires a result from task "task-verify" and the batch carries none';
    const adjudicated = { claims: 0, requiredResults: 1, fields: 0, evidence: 0, deviations: 0, verification: 0, decisions: 0 };
    const earlierBundle = {
      bundleVersion: '1.0',
      kind: 'settlement-adjudication',
      operationId: EARLIER_OPERATION,
      streamId: STREAM,
      requestDigest: EARLIER_DIGEST,
      capsule,
      outcome: 'rejected',
      acceptedTasks: [],
      findings: [{ kind: 'missing-claim', subject: 'task-verify', at: 'claims', message }],
      claims: [],
      deviations: [],
      decisions: [],
      adjudicated,
      verification: [],
      settledAt: '2026-01-01T00:00:00.000Z',
    };
    const digest = await store.bundleStore.put(Buffer.from(`${JSON.stringify(earlierBundle)}\n`, 'utf8'));
    const record = ExecutionSettledData.parse({
      operationId: EARLIER_OPERATION,
      workflowId: capsule.workflowId,
      capsuleVersion: 7,
      batchId: EARLIER_BATCH,
      definitionVersion: capsule.definitionVersion,
      outcome: 'rejected',
      acceptedTasks: [],
      findingCounts: [{ kind: 'missing-claim', count: 1 }],
      adjudicated,
      requestDigest: EARLIER_DIGEST,
      [BUNDLE_REF_FIELD]: [{ artifactId: `run-bundle:settlement-adjudication:${EARLIER_BATCH}:7`, digest }],
    });
    const [ref] = record.bundleRefs;
    if (ref === undefined) throw new Error('the record written by hand references no bundle');
    const stored = await store.getAppender().decideOnce<SettlementReceipt>(EARLIER_OPERATION, EARLIER_DIGEST, (tx) => ({
      streamId: STREAM,
      events: [{ type: 'execution.settled', data: record }],
      result: {
        operationId: EARLIER_OPERATION,
        streamId: STREAM,
        capsule,
        outcome: 'rejected',
        acceptedTasks: [],
        findings: [{ kind: 'missing-claim', subject: 'task-verify', at: 'claims', message }],
        adjudicated,
        requestDigest: EARLIER_DIGEST,
        tailSequence: tx.readStream(STREAM).version + 1,
        verification: [],
        bundleRefs: [ref],
      },
    }));
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();

    const unavailable = vi.spyOn(store.bundleStore, 'resolve').mockRejectedValue(new Error('historical custody unavailable'));
    const retries: Record<string, unknown>[] = [{}, { claims: [] }];
    for (const body of retries) {
      const replayed = receiptOf(await settle({ featureId: STREAM, capsuleVersion: 7, batchId: EARLIER_BATCH, ...body }));
      expect(replayed).toEqual(stored);
      expect(replayed.outcome).toBe('rejected');
      expect(findingsOf(replayed)).toEqual([['missing-claim', 'task-verify', 'claims']]);
    }
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);

    expect(unavailable).not.toHaveBeenCalled();
    unavailable.mockRestore();
    const fresh = await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-claimless-now' });
    expect(fresh).toMatchObject({
      success: false,
      error: { code: 'INVALID_INPUT', message: expect.stringContaining('carries no claim') },
    });
    expect(await store.query(STREAM)).toHaveLength(tail);
  });
});

/**
 * A claim can report its task as failed, blocked or skipped. Settlement verifies nothing for such
 * a claim and records no completion from it. The task is unresolved, and the completed claims of
 * the batch are verified apart from it.
 *
 * The capsule of these tests requires `task-verify` and a second task, and it delegates the
 * decisions that prepare compiles. `recordCompletion` leaves the completion fact of a task on the
 * stream. `storedText` gives the bytes of the settlement bundle of a receipt as text.
 */
describe('settle — a claim that reports the status of its task', () => {
  const STATUS_VERSION = 60;
  const SECOND_TASK = 'task-second';
  const REASON = 'the schema migration is not merged';
  const DEVIATION = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };
  const ACTOR = 'human:reviewer';
  const RATIONALE = 'the assumption was wrong and the workaround is sound';

  beforeEach(async () => {
    const capsule = withBuiltInDelegatedDecisions(capsuleWithTask(SECOND_TASK, STATUS_VERSION));
    await seedPrepared({
      ...capsule,
      settlementContract: { ...capsule.settlementContract, requiredResults: [SECOND_TASK, 'task-verify'] },
    });
  });

  function reporting(status: string, taskId = SECOND_TASK): Record<string, unknown> {
    return { taskId, status, reason: REASON };
  }

  function secondClaim(): Record<string, unknown> {
    return { taskId: SECOND_TASK, fields: { passed: true, worktreePath: worktreeOf(SECOND_TASK) }, evidence: [] };
  }

  function batch(batchId: string, claims: readonly unknown[]): Record<string, unknown> {
    return { featureId: STREAM, capsuleVersion: STATUS_VERSION, batchId, claims };
  }

  function findingsOf(receipt: SettlementReceipt): string[][] {
    return receipt.findings.map((finding) => [finding.kind, finding.subject, finding.at]);
  }

  function tracesOf(receipt: SettlementReceipt): string[][] {
    return (receipt.verification ?? []).map((trace) => [trace.taskId, trace.outcome]);
  }

  function accepting(held: SettlementReceipt): Record<string, unknown>[] {
    return (held.pendingDeviations ?? []).map((pending) => ({
      deviationId: pending.deviationId,
      decision: 'accepted',
      actor: ACTOR,
      rationale: RATIONALE,
    }));
  }

  async function recordCompletion(taskId: string): Promise<void> {
    await store.append(STREAM, { type: 'task.completed', data: { taskId, verified: false } });
  }

  async function storedText(receipt: SettlementReceipt): Promise<string> {
    const digest = receipt.bundleRefs?.[0]?.digest;
    if (digest === undefined) throw new Error('the receipt references no bundle');
    return Buffer.from(await store.bundleStore.resolve(digest)).toString('utf8');
  }

  /**
   * One claim is not completed and one is completed, so the shape pass leaves one finding that
   * does not stop verification. The completed task is verified and recorded complete. The gate
   * of the second task is seeded, so a segment for it commits if one runs. No segment runs for
   * it, and it has no completion.
   *
   * The receipt names the second task as unresolved, with the kind of its status as the cause.
   * The entry has no halted leaf and no operation, because no segment ran. The record and the
   * bundle agree, and a retry returns the same receipt.
   */
  it.each([
    ['failed', 'task-failed'],
    ['blocked', 'task-blocked'],
    ['skipped', 'task-skipped'],
  ])(
    'Settle_AClaimWithTheStatus_%s_BesideACompletedClaim_VerifiesTheCompletedTaskAndNeedsACorrection',
    async (status, cause) => {
      await seedPassingStaticAnalysis(SECOND_TASK);
      const args = batch(`batch-${status}`, [passingClaim(), reporting(status)]);
      const receipt = receiptOf(await settle(args));
      expect(receipt.outcome).toBe('corrective-capsule');
      expect(findingsOf(receipt)).toEqual([[cause, SECOND_TASK, 'claims[1]']]);
      expect(receipt.findings[0]?.message).toContain(REASON);
      expect(receipt.acceptedTasks).toEqual(['task-verify']);
      expect(receipt.unresolved).toStrictEqual([{ taskId: SECOND_TASK, cause }]);
      expect(receipt.adjudicated).toMatchObject({ claims: 2, requiredResults: 2, fields: 2, verification: 1 });

      expect(receipt.verification).toEqual([expect.objectContaining({ taskId: 'task-verify', outcome: 'verified' })]);
      const segments = (await rowsOf(INTENT_EXECUTED_EVENT)).map((row) => row.data as { operationId?: unknown });
      expect(segments.map((segment) => segment.operationId)).toEqual([receipt.verification?.[0]?.operationId]);
      expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify']);

      const rows = await settledRows();
      expect(rows).toHaveLength(1);
      const record = ExecutionSettledData.parse(rows[0]?.data);
      expect(record.outcome).toBe('corrective-capsule');
      expect(record.acceptedTasks).toEqual(['task-verify']);
      expect(record.unresolvedTasks).toStrictEqual([{ taskId: SECOND_TASK, cause }]);
      expect(record.findingCounts).toEqual([{ kind: cause, count: 1 }]);
      expect((await bundleOf(receipt)).claims).toStrictEqual([
        { taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] },
        { taskId: SECOND_TASK, status, reason: REASON, fields: {}, evidence: [] },
      ]);

      const tail = (await store.query(STREAM)).length;
      expect(receiptOf(await settle(args))).toEqual(receipt);
      expect(await store.query(STREAM)).toHaveLength(tail);
    },
  );

  /**
   * The denominator of the statuses: the three cases above are each status that is not `completed`.
   */
  it('Settle_TheStatusesOfAClaimThatIsNotCompleted_AreTheThreeThatTheCasesCover', () => {
    expect([...INCOMPLETE_CLAIM_STATUSES]).toEqual(['failed', 'blocked', 'skipped']);
  });

  /**
   * The block is removed after the first batch. The correction is a new batch on the same capsule
   * that claims the task as completed. Its segment commits, and the other requirement has its
   * recorded completion.
   */
  it('Settle_ACorrectionAfterABlockedClaim_ClaimsTheTaskAsCompletedAndSettles', async () => {
    const first = receiptOf(await settle(batch('batch-blocked-first', [passingClaim(), reporting('blocked')])));
    expect(first.outcome).toBe('corrective-capsule');
    expect(first.unresolved?.map((task) => task.taskId)).toEqual([SECOND_TASK]);

    await seedPassingStaticAnalysis(SECOND_TASK);
    const corrected = receiptOf(await settle(batch('batch-blocked-correction', [secondClaim()])));
    expect(corrected.outcome).toBe('settled');
    expect(corrected).not.toHaveProperty('unresolved');
    expect(tracesOf(corrected)).toEqual([
      ['task-verify', 'already-complete'],
      [SECOND_TASK, 'verified'],
    ]);
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify', SECOND_TASK]);
  });

  /** An explicit blocked report stays unresolved even when an earlier result was accepted. */
  it('Settle_AReportOfBlockedWork_DoesNotReplaceEarlierVerifierStanding', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const earlier = receiptOf(await settle(batch('batch-verified-earlier', [secondClaim()])));
    expect(earlier.outcome).toBe('settled');
    expect(tracesOf(earlier)).toEqual([[SECOND_TASK, 'verified']]);
    const recordedBefore = (await completionRows()).filter((row) => row.data.taskId === SECOND_TASK);

    const receipt = receiptOf(await settle(batch('batch-reports-blocked', [passingClaim(), reporting('blocked')])));
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(findingsOf(receipt)).toEqual([['task-blocked', SECOND_TASK, 'claims[1]']]);
    expect(receipt.unresolved).toEqual([{ taskId: SECOND_TASK, cause: 'task-blocked' }]);
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(tracesOf(receipt)).toEqual([
      [SECOND_TASK, 'already-complete'],
      ['task-verify', 'verified'],
    ]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(2);
    const recordedAfter = await completionRows();
    expect(recordedAfter.filter((row) => row.data.taskId === SECOND_TASK)).toEqual(recordedBefore);

    const resumed = receiptOf(await settle(batch('batch-completion-reused', [secondClaim()])));
    expect(resumed.outcome).toBe('settled');
    expect(resumed.findings).toEqual([]);
    expect(resumed.acceptedTasks).toEqual([SECOND_TASK]);
    expect(tracesOf(resumed)).toEqual([
      [SECOND_TASK, 'already-complete'],
      ['task-verify', 'already-complete'],
    ]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(2);
    expect(await completionRows()).toEqual(recordedAfter);
  });

  /**
   * The stale check comes before the status. The revision row is written by hand, and it names
   * the second task after the capsule. The stream also shows that task complete. The claim for it
   * is stale all the same, and nothing is verified.
   */
  it('Settle_AClaimThatIsNotCompleted_ForATaskALaterRevisionNamed_NeedsARecompile', async () => {
    await recordCompletion(SECOND_TASK);
    const digest = await store.bundleStore.put(Buffer.from('{"note":"a revision written by hand"}\n', 'utf8'));
    await store.append(STREAM, {
      type: 'design.revised',
      data: DesignRevisedData.parse({
        operationId: 'settle:revised-by-hand',
        workflowId: baseValidCapsule().identity.workflowId,
        capsuleVersion: 7,
        batchId: 'batch-revised-by-hand',
        priorDesignVersion: 1,
        nextDesignVersion: 2,
        deviationIds: ['dev:written-by-hand'],
        affectedTasks: [SECOND_TASK],
        [BUNDLE_REF_FIELD]: [{ artifactId: 'run-bundle:settlement-adjudication:batch-revised-by-hand:7', digest }],
      }),
    });

    const receipt = receiptOf(await settle(batch('batch-stale-report', [passingClaim(), reporting('blocked')])));
    expect(receipt.outcome).toBe('recompile-required');
    expect(findingsOf(receipt)).toEqual([['claim-superseded-by-revision', SECOND_TASK, 'claims[1].taskId']]);
    expect(receipt.verification).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
  });

  /**
   * The held batch carries one blocked claim and one completed claim. The hold decides the outcome
   * of the first round, so nothing is verified and the receipt names no unresolved task.
   *
   * The decision round reads the claims back from the bundle of the first round. The blocked
   * claim is still blocked: no segment runs for it, although its gate is seeded. The completed
   * claim is verified, and the batch needs a correction for the blocked task.
   */
  it('Settle_ADecisionOnAHeldBatchWithABlockedClaim_VerifiesTheCompletedClaimAndNeedsACorrection', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const held = receiptOf(
      await settle({ ...batch('batch-held-blocked', [passingClaim(), reporting('blocked')]), deviations: [DEVIATION] }),
    );
    expect(held.outcome).toBe('deviation-pending');
    expect(findingsOf(held).map(([kind]) => kind)).toEqual(['task-blocked', 'deviation-awaiting-approval']);
    expect(held.acceptedTasks).toEqual(['task-verify']);
    expect(held).not.toHaveProperty('unresolved');
    expect(held.verification).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);

    const decided = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: STATUS_VERSION,
        batchId: 'batch-held-blocked',
        decisions: accepting(held),
      }),
    );
    expect(decided.outcome).toBe('corrective-capsule');
    expect(decided.round).toBe(1);
    expect(findingsOf(decided)).toEqual([['task-blocked', SECOND_TASK, 'claims[1]']]);
    expect(decided.acceptedTasks).toEqual(['task-verify']);
    expect(decided.unresolved).toStrictEqual([{ taskId: SECOND_TASK, cause: 'task-blocked' }]);
    expect(tracesOf(decided)).toEqual([['task-verify', 'verified']]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify']);

    const records = (await settledRows()).map((row) => ExecutionSettledData.parse(row.data));
    expect(records.map((record) => [record.outcome, record.round])).toEqual([
      ['deviation-pending', undefined],
      ['corrective-capsule', 1],
    ]);
    expect(records[0]).not.toHaveProperty('unresolvedTasks');
    expect(records[1]?.unresolvedTasks).toStrictEqual([{ taskId: SECOND_TASK, cause: 'task-blocked' }]);
  });

  /**
   * The two claims are the maximal claims: between them they set each key that a stored claim
   * has. The completed claim cites a recorded evidence row, records a delegated choice, and spells
   * out the default status. The blocked claim spells out its empty fields and its empty evidence.
   *
   * The batch is held, so its claims go to the bundle of the first round. The decision round
   * reads them back and writes them to its own bundle. Both bundles hold the same two claims in
   * the normal form. The decision round judged the fields, the evidence, the status and the choice.
   * Its record names the choice, and the record of the held round names none.
   */
  it('Settle_AMaximalClaim_SurvivesTheRequestTheBundleAndTheDecisionRoundUnchanged', async () => {
    const evidenceId = await seedGateEvidence(store, {
      streamId: STREAM,
      requirementId: ladderRequirementId('test'),
      phaseAttemptId,
    });
    const choice = { delegatedDecision: 'implementation-approach', statement: 'a table drives the parser' };
    const completed = {
      taskId: 'task-verify',
      status: 'completed',
      fields: { worktreePath: worktreeOf('task-verify'), passed: true },
      evidence: [{ kind: 'test', ref: evidenceId }],
      rationale: [choice],
    };
    const blocked = { taskId: SECOND_TASK, status: 'blocked', reason: REASON, fields: {}, evidence: [], rationale: [] };
    const normal = [
      {
        taskId: 'task-verify',
        fields: { passed: true, worktreePath: worktreeOf('task-verify') },
        evidence: [{ kind: 'test', ref: evidenceId }],
        rationale: [choice],
      },
      { taskId: SECOND_TASK, status: 'blocked', reason: REASON, fields: {}, evidence: [] },
    ];
    const keysSet = new Set(normal.flatMap((claim) => Object.keys(claim)));
    expect([...keysSet].sort()).toEqual(Object.keys(ClaimTraceSchema.shape).sort());
    const registered = settleActions.find((action) => action.name === 'settle');
    expect(registered?.schema.safeParse(batch('batch-maximal', [completed, blocked])).success).toBe(true);

    const held = receiptOf(
      await settle({ ...batch('batch-maximal', [completed, blocked]), deviations: [DEVIATION] }),
    );
    expect(held.outcome).toBe('deviation-pending');
    const heldClaims = (await bundleOf(held)).claims;
    expect(heldClaims).toStrictEqual(normal);

    const decided = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: STATUS_VERSION, batchId: 'batch-maximal', decisions: accepting(held) }),
    );
    expect(decided.round).toBe(1);
    const decidedClaims = (await bundleOf(decided)).claims;
    expect(decidedClaims).toStrictEqual(heldClaims);
    expect(decidedClaims).toStrictEqual(normal);

    expect(decided.outcome).toBe('corrective-capsule');
    expect(decided.adjudicated).toMatchObject({ claims: 2, fields: 2, evidence: 1, verification: 1, decisions: 1 });
    expect(decided.unresolved).toStrictEqual([{ taskId: SECOND_TASK, cause: 'task-blocked' }]);
    expect(decided.findings[0]?.message).toContain(REASON);
    expect((await completionRows()).map((row) => row.data)).toEqual([
      { taskId: 'task-verify', verified: false, worktreePath: worktreeOf('task-verify'), commit: await taskCommit('task-verify') },
    ]);
    const records = (await settledRows()).map((row) => ExecutionSettledData.parse(row.data));
    expect(records.map((record) => [record.outcome, record.rationales])).toStrictEqual([
      ['deviation-pending', undefined],
      ['corrective-capsule', [{ taskId: 'task-verify', delegatedDecision: 'implementation-approach' }]],
    ]);
  });

  /**
   * Claims from before the status field still decode. The stored bytes stay exact and the
   * unauthenticated held row cannot authorize verification.
   */
  it('Settle_HistoricalClaimsWithNoStatus_DecodeWithoutRejudgment', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const EARLIER_BATCH = 'batch-held-before-status';
    const compiled = baseValidCapsule().identity;
    const capsule = {
      workflowId: compiled.workflowId,
      definitionVersion: compiled.definitionVersion,
      designVersion: compiled.designVersion,
      capsuleVersion: STATUS_VERSION,
      batchId: EARLIER_BATCH,
    };
    const operationId = 'settle:held-before-a-claim-had-a-status';
    const requestDigest = 'sha256:held-before-a-claim-had-a-status';
    const earlierClaims = [
      { taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] },
      { taskId: SECOND_TASK, fields: { passed: true, worktreePath: worktreeOf(SECOND_TASK) }, evidence: [] },
    ];
    const adjudicated = { claims: 2, requiredResults: 2, fields: 4, evidence: 0, deviations: 1, verification: 0, decisions: 0 };
    const earlierText = `${JSON.stringify({
      bundleVersion: '1.0',
      kind: 'settlement-adjudication',
      operationId,
      streamId: STREAM,
      requestDigest,
      capsule,
      outcome: 'deviation-pending',
      acceptedTasks: [SECOND_TASK, 'task-verify'],
      findings: [
        {
          kind: 'deviation-awaiting-approval',
          subject: 'invalidated-assumption',
          at: 'deviations[0].deviationKind',
          message: 'held for approval',
        },
      ],
      claims: earlierClaims,
      deviations: [DEVIATION],
      decisions: [],
      adjudicated,
      verification: [],
      settledAt: '2026-01-01T00:00:00.000Z',
    })}\n`;
    expect(earlierText).not.toContain('"status"');
    expect(earlierText).not.toContain('"reason"');
    const digest = await store.bundleStore.put(Buffer.from(earlierText, 'utf8'));
    await store.append(STREAM, {
      type: 'execution.settled',
      data: ExecutionSettledData.parse({
        operationId,
        workflowId: capsule.workflowId,
        capsuleVersion: STATUS_VERSION,
        batchId: EARLIER_BATCH,
        definitionVersion: capsule.definitionVersion,
        outcome: 'deviation-pending',
        acceptedTasks: [SECOND_TASK, 'task-verify'],
        findingCounts: [{ kind: 'deviation-awaiting-approval', count: 1 }],
        adjudicated,
        requestDigest,
        [BUNDLE_REF_FIELD]: [{ artifactId: `run-bundle:settlement-adjudication:${EARLIER_BATCH}:${STATUS_VERSION}`, digest }],
      }),
    });

    const tail = (await store.query(STREAM)).length;
    const bytes = await store.bundleStore.resolve(digest);
    expect(Buffer.from(bytes).toString('utf8')).toBe(earlierText);
    expect(decodeSettlementBundle(bytes).claims).toStrictEqual(earlierClaims);
    const result = await settle({
      featureId: STREAM,
      capsuleVersion: STATUS_VERSION,
      batchId: EARLIER_BATCH,
      decisions: [
        { deviationId: deviationIdOf(capsule, DEVIATION), decision: 'accepted', actor: ACTOR, rationale: RATIONALE },
      ],
    });
    expect(result.error).toMatchObject({
      code: 'CAPSULE_UNRESOLVED',
      message: expect.stringContaining('original operation claim is missing'),
    });
    expect(await completionRows()).toEqual([]);
    expect(await rowsOf('deviation.decided')).toEqual([]);
    expect(await store.query(STREAM)).toHaveLength(tail);
  });

  /**
   * The digests use independent canonical JSON hashing with the corrected fixture identity.
   * The stored texts retain the earlier claim shape without status. A batch that an earlier build
   * recorded is found by its digest on a retry, so the digest of a completed claim must not move.
   *
   * Replay recognizes the old spelling, explicit completed status, and an empty rationale list.
   * These spellings leave the stored bytes unchanged.
   */
  it('Settle_ACompletedClaim_KeepsTheRequestDigestAndTheStoredBytesOfTheEarlierBuild', async () => {
    const PLAIN_DIGEST = 'sha256:f0a4924c865326ed7dae79b6a3e46359f4952898196ffd2da60725fe6fa0191e';
    const PLAIN_STORED =
      '"claims":[{"evidence":[],"fields":{"passed":true,"worktreePath":"/nonexistent-settle-worktree"},"taskId":"task-verify"}]';
    const CITING_DIGEST = 'sha256:517cb744eac8d75fa2fe1606821c69f5c659913d125cae76e2964ffb30688ebb';
    const CITING_STORED =
      '"claims":[{"evidence":[{"kind":"test","ref":"run-1"}],"fields":{"passed":true,"worktreePath":"/nonexistent-settle-worktree"},"taskId":"task-verify"}]';
    const onTheBaseCapsule = (batchId: string, claims: readonly unknown[]): Record<string, unknown> => ({
      featureId: STREAM,
      capsuleVersion: 7,
      batchId,
      claims,
    });

    const historical = { taskId: 'task-verify', fields: { passed: true, worktreePath: '/nonexistent-settle-worktree' }, evidence: [] };
    const cited = { ...historical, evidence: [{ kind: 'test', ref: 'run-1' }] };
    for (const [batchId, claim, requestDigest, storedClaim, outcome] of [
      ['batch-pinned-claim', historical, PLAIN_DIGEST, PLAIN_STORED, 'settled'],
      ['batch-pinned-citing', cited, CITING_DIGEST, CITING_STORED, 'rejected'],
    ] as const) {
      const compiled = baseValidCapsule().identity;
      const identity = {
        workflowId: compiled.workflowId, definitionVersion: compiled.definitionVersion,
        designVersion: compiled.designVersion, capsuleVersion: 7, batchId,
      };
      const operationId = settlementClaimKey(STREAM, identity);
      const acceptedTasks = outcome === 'settled' ? ['task-verify'] : [];
      const findings = outcome === 'settled' ? [] : [
        { kind: 'inadmissible-evidence' as const, subject: 'task-verify', at: 'claims[0].evidence[0]', message: 'unresolved evidence' },
      ];
      const adjudicated = {
        claims: 1, requiredResults: 1, fields: 2, evidence: claim.evidence.length,
        deviations: 0, verification: outcome === 'settled' ? 1 : 0, decisions: 0,
      };
      const bundle = {
        bundleVersion: '1.0', kind: 'settlement-adjudication', operationId, streamId: STREAM, requestDigest,
        capsule: identity, outcome, acceptedTasks, findings, adjudicated, claims: [claim], deviations: [],
        decisions: [], verification: [], settledAt: '2026-01-01T00:00:00.000Z',
      };
      const text = `${canonicalJson(bundle)}
`;
      expect(text).toContain(storedClaim);
      const digest = await store.bundleStore.put(Buffer.from(text));
      const bundleRefs = [{ artifactId: `run-bundle:settlement-adjudication:${batchId}:7`, digest }];
      const record = ExecutionSettledData.parse({
        operationId, workflowId: identity.workflowId, capsuleVersion: 7, batchId,
        definitionVersion: identity.definitionVersion, requestDigest, outcome, acceptedTasks, adjudicated, bundleRefs,
        findingCounts: findings.map(({ kind }) => ({ kind, count: 1 })),
      });
      const stored = await store.getAppender().decideOnce<SettlementReceipt>(operationId, requestDigest, (tx) => ({
        streamId: STREAM,
        events: [{ type: 'execution.settled', data: record }],
        result: {
          operationId, streamId: STREAM, capsule: identity, requestDigest, outcome, acceptedTasks, findings,
          adjudicated, bundleRefs, verification: [], tailSequence: tx.readStream(STREAM).version + 1,
        },
      }));
      const tail = (await store.query(STREAM)).length;
      for (const retry of [claim, { ...claim, status: 'completed' }, { ...claim, rationale: [] }]) {
        expect(receiptOf(await settle(onTheBaseCapsule(batchId, [retry])))).toEqual(stored);
      }
      expect(await storedText(stored)).toBe(text);
      expect(await store.query(STREAM)).toHaveLength(tail);
    }
    expect(await completionRows()).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
  });

  /**
   * The status and the reason are part of the request. A retry in another spelling of the same
   * claims gets the first receipt. A claim with another reason, another status or a result is a
   * different request for the batch, and it is refused.
   */
  it('Settle_TheStatusAndTheReasonOfAClaim_ArePartOfTheRequest', async () => {
    const first = receiptOf(await settle(batch('batch-status-request', [passingClaim(), reporting('blocked')])));
    expect(first.outcome).toBe('corrective-capsule');

    const spelledOut = receiptOf(
      await settle(
        batch('batch-status-request', [
          { ...passingClaim(), status: 'completed' },
          { ...reporting('blocked'), fields: {}, evidence: [] },
        ]),
      ),
    );
    expect(spelledOut).toEqual(first);

    const changes = [{ ...reporting('blocked'), reason: 'another reason' }, reporting('failed'), secondClaim()];
    for (const changed of changes) {
      const result = await settle(batch('batch-status-request', [passingClaim(), changed]));
      expect(result.success, JSON.stringify(changed)).toBe(false);
      expect(result.error?.code).toBe('OPERATION_DIGEST_MISMATCH');
    }
    expect(await settledRows()).toHaveLength(1);
  });

  /**
   * The rules between the status, the reason, the fields and the evidence. A claim that breaks
   * one makes the request invalid, and the call fails before any effect. It leaves no row, no
   * blob and no claim on the batch id. The same batch id then takes a well-formed batch.
   */
  it('Settle_AClaimThatBreaksAStatusRule_IsRefusedAsInvalidInputBeforeAnyEffect', async () => {
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();
    const broken: [Record<string, unknown>, string][] = [
      [{ taskId: SECOND_TASK, status: 'blocked' }, "claims[1].reason is required with the status 'blocked'"],
      [{ ...secondClaim(), reason: REASON }, 'claims[1].reason is given only with the status'],
      [{ ...secondClaim(), status: 'completed', reason: REASON }, 'claims[1].reason is given only with the status'],
      [{ ...reporting('failed'), fields: { passed: false } }, 'so it carries no fields and no evidence'],
      [{ ...reporting('skipped'), evidence: [{ kind: 'test', ref: 'run-1' }] }, 'so it carries no fields and no evidence'],
      [
        { ...reporting('blocked'), reason: 'x'.repeat(MAX_CLAIM_REASON_LENGTH + 1) },
        'claims[1].reason must be text of 1 to 280 characters',
      ],
      [reporting('done'), 'claims[1].status must be one of'],
    ];
    for (const [claim, reason] of broken) {
      const result = await settle(batch('batch-broken-status', [passingClaim(), claim]));
      expect(result.success, JSON.stringify(claim)).toBe(false);
      expect(result.error?.code).toBe('INVALID_INPUT');
      expect(result.error?.message).toContain(reason);
    }
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);

    const wellFormed = receiptOf(await settle(batch('batch-broken-status', [passingClaim(), reporting('blocked')])));
    expect(wellFormed.outcome).toBe('corrective-capsule');
  });

  /**
   * The registered schema is the one that dispatch parses before the handler runs. It admits each
   * status and a reason of 280 characters. It refuses an unknown status, a longer reason, and a
   * claim key that it does not declare. The description of the status states each meaning.
   */
  it('Settle_TheRegisteredSchema_AdmitsTheStatusAndBoundsTheReason', () => {
    const registered = settleActions.find((action) => action.name === 'settle');
    if (registered === undefined) throw new Error('the settle action is not registered');
    const admits = (claim: Record<string, unknown>): boolean =>
      registered.schema.safeParse(batch('batch-schema', [claim])).success;

    expect(admits(passingClaim())).toBe(true);
    expect(admits({ ...passingClaim(), status: 'completed' })).toBe(true);
    for (const status of INCOMPLETE_CLAIM_STATUSES) expect(admits(reporting(status)), status).toBe(true);
    expect(admits({ ...reporting('blocked'), reason: 'x'.repeat(MAX_CLAIM_REASON_LENGTH) })).toBe(true);

    expect(admits(reporting('done'))).toBe(false);
    expect(admits({ ...reporting('blocked'), reason: 'x'.repeat(MAX_CLAIM_REASON_LENGTH + 1) })).toBe(false);
    expect(admits({ ...reporting('blocked'), reason: '' })).toBe(false);
    expect(admits({ ...reporting('blocked'), because: REASON })).toBe(false);

    const texts = descriptionsIn(zodToJsonSchema(registered.schema));
    const statusText = texts.find((text) => text.includes('Default `completed`')) ?? '';
    for (const status of INCOMPLETE_CLAIM_STATUSES) {
      expect(statusText, `the text states no meaning for ${status}`).toContain(`\`${status}\`: `);
    }
    expect(texts.filter((text) => text.includes('no fields and no evidence'))).toHaveLength(1);
  });
});

/**
 * A completed claim can record a choice under a decision that the capsule delegates. The batch is
 * then accepted with rationale when it has no finding. The record names each choice, and the
 * bundle keeps the statement. A rationale grants nothing: the gates of the task do not change.
 *
 * The capsule of these tests requires `task-verify` and a second task, and it delegates the
 * decisions that prepare compiles. The gate of `task-verify` is seeded, and a test seeds the gate
 * of the second task when the segment of that task must commit.
 */
describe('settle — a claim that records a delegated choice', () => {
  const RATIONALE_VERSION = 80;
  const SECOND_TASK = 'task-second';
  const CHOICE = {
    delegatedDecision: 'implementation-approach',
    statement: 'a table drives the parser, because the grammar has no recursion',
  };
  const ORDER_CHOICE = { delegatedDecision: 'execution-order', statement: 'the two tasks ran in sequence' };
  const OUTSIDE_CHOICE = { delegatedDecision: 'published-contract-change', statement: 'the event gained a field' };
  const DEVIATION = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };
  const ACTOR = 'human:reviewer';

  const MEDIUM_VERSION = RATIONALE_VERSION + 1;

  function delegatingCapsule(capsuleVersion: number, riskTier: 'low' | 'medium'): RemitCapsuleV1 {
    const capsule = withBuiltInDelegatedDecisions(capsuleWithTask(SECOND_TASK, capsuleVersion));
    const terms = Object.entries(capsule.settlementContract.taskVerification ?? {}).map(
      ([taskId, term]): [string, typeof term] => [taskId, { ...term, riskTier }],
    );
    return {
      ...capsule,
      settlementContract: {
        requiredResults: [SECOND_TASK, 'task-verify'],
        taskVerification: Object.fromEntries(terms),
      },
    };
  }

  async function prepareDelegatingCapsule(): Promise<void> {
    await seedPrepared(delegatingCapsule(RATIONALE_VERSION, 'low'));
  }

  beforeEach(prepareDelegatingCapsule);

  function secondClaim(): Record<string, unknown> {
    return { taskId: SECOND_TASK, fields: { passed: true, worktreePath: worktreeOf(SECOND_TASK) }, evidence: [] };
  }

  function choosing(claim: Record<string, unknown>, ...rationale: unknown[]): Record<string, unknown> {
    return { ...claim, rationale };
  }

  function batch(batchId: string, claims: readonly unknown[]): Record<string, unknown> {
    return { featureId: STREAM, capsuleVersion: RATIONALE_VERSION, batchId, claims };
  }

  function findingsOf(receipt: SettlementReceipt): string[][] {
    return receipt.findings.map((finding) => [finding.kind, finding.subject, finding.at]);
  }

  function tracesOf(receipt: SettlementReceipt): string[][] {
    return (receipt.verification ?? []).map((trace) => [trace.taskId, trace.outcome]);
  }

  async function records(): Promise<ReturnType<typeof ExecutionSettledData.parse>[]> {
    return (await settledRows()).map((row) => ExecutionSettledData.parse(row.data));
  }

  /**
   * The denominator of the positive cases. The ids are the ones that prepare compiles today, and
   * each delegated decision of the capsule has one. The id of the refused choice is an escalation
   * boundary of the same authority, and not a delegated decision.
   */
  it('Settle_TheDelegatedDecisionsOfTheCapsule_AreTheTwoThatPrepareCompiles', () => {
    const authority = builtInWorkflowAuthority();
    expect(authority.delegatedDecisions.map((decision) => decision.id)).toEqual([CHOICE.delegatedDecision, ORDER_CHOICE.delegatedDecision]);
    expect(authority.escalationBoundaries.map((boundary) => boundary.id)).toContain(OUTSIDE_CHOICE.delegatedDecision);
    expect(baseValidCapsule().authority.delegatedDecisions.map((decision) => decision.id)).toEqual([undefined]);
  });

  /**
   * Both tasks pass their gates, and both claims record a choice. The batch has no finding, so it
   * is accepted with rationale. The receipt has the fields of a settled receipt and no other. The
   * field `phaseMove` says what the commit did to the phase.
   *
   * The record names each choice as the task and the id of the decision, sorted, and it holds no
   * statement. The bundle keeps each claim whole, with the statement of each choice. A retry
   * returns the same receipt, and it appends no row and stores no blob.
   */
  it('Settle_ABatchWithNoFindingAndARecordedChoice_IsAcceptedWithRationale', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const args = batch('batch-rationale', [choosing(passingClaim(), CHOICE), choosing(secondClaim(), ORDER_CHOICE, CHOICE)]);
    const receipt = receiptOf(await settle(args));
    expect(receipt.outcome).toBe('accepted-with-rationale');
    expect(receipt.findings).toEqual([]);
    expect(receipt.acceptedTasks).toEqual([SECOND_TASK, 'task-verify']);
    expect(tracesOf(receipt)).toEqual([
      ['task-verify', 'verified'],
      [SECOND_TASK, 'verified'],
    ]);
    expect(receipt.adjudicated).toMatchObject({ claims: 2, requiredResults: 2, verification: 2 });
    expect(Object.keys(receipt).sort()).toEqual(
      [
        'acceptedTasks',
        'adjudicated',
        'bundleRefs',
        'capsule',
        'findings',
        'operationId',
        'outcome',
        'phaseMove',
        'requestDigest',
        'round',
        'streamId',
        'tailSequence',
        'verification',
      ].sort(),
    );
    expect((await completionRows()).map((row) => row.data.taskId).sort()).toEqual([SECOND_TASK, 'task-verify']);

    const rows = await records();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.outcome).toBe('accepted-with-rationale');
    expect(rows[0]?.acceptedTasks).toEqual([SECOND_TASK, 'task-verify']);
    expect(rows[0]?.rationales).toStrictEqual([
      { taskId: SECOND_TASK, delegatedDecision: 'execution-order' },
      { taskId: SECOND_TASK, delegatedDecision: 'implementation-approach' },
      { taskId: 'task-verify', delegatedDecision: 'implementation-approach' },
    ]);
    expect(rows[0]).not.toHaveProperty('unresolvedTasks');
    expect(rows[0]?.findingCounts).toEqual([]);
    const rowText = JSON.stringify((await settledRows())[0]?.data);
    expect(rowText).not.toContain(CHOICE.statement);
    expect(rowText).not.toContain(ORDER_CHOICE.statement);

    const bundle = await bundleOf(receipt);
    expect(bundle.outcome).toBe('accepted-with-rationale');
    expect(bundle.claims).toStrictEqual([
      { taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [], rationale: [CHOICE] },
      { taskId: SECOND_TASK, fields: { passed: true, worktreePath: worktreeOf(SECOND_TASK) }, evidence: [], rationale: [ORDER_CHOICE, CHOICE] },
    ]);

    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();
    expect(receiptOf(await settle(args))).toEqual(receipt);
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(2);
  });

  /**
   * A rationale grants nothing. The batch runs twice, each time on a new store with the same seed.
   * The first run has no rationale, and the second has a choice on each claim. The first run
   * settles, and the second is accepted with rationale.
   *
   * The capsule freezes both tasks at the medium tier. A rationale that lowers the tier then
   * changes the steering and the request digest of each segment. At the low tier no tier is lower.
   *
   * The verification of each task is the same in both runs. The segment has the same operation,
   * the same request digest over its arguments, the same steering and the same leaves with the
   * same results. The gate rows and the completion facts are the same too.
   */
  it('Settle_ABatchWithARationaleAndTheSameBatchWithoutIt_RunTheSameGates', async () => {
    const observe = async (claims: readonly unknown[]): Promise<Record<string, unknown>> => {
      await seedPrepared(delegatingCapsule(MEDIUM_VERSION, 'medium'));
      await seedPassingStaticAnalysis(SECOND_TASK);
      const receipt = receiptOf(
        await settle({ ...batch('batch-same-gates', claims), capsuleVersion: MEDIUM_VERSION }),
      );
      const segments = (await rowsOf(INTENT_EXECUTED_EVENT)).map((row) => OrchestrateIntentExecutedData.parse(row.data));
      const gates = (await rowsOf('gate.executed')).map((row) => row.data as { gateName?: unknown; passed?: unknown });
      return {
        outcome: receipt.outcome,
        operationId: receipt.operationId,
        acceptedTasks: receipt.acceptedTasks,
        findings: receipt.findings,
        adjudicated: receipt.adjudicated,
        traces: (receipt.verification ?? []).map((trace) => [trace.taskId, trace.outcome, trace.operationId]),
        segments: segments.map((segment) => ({
          operationId: segment.operationId,
          intent: segment.intent,
          outcome: segment.outcome,
          requestDigest: segment.requestDigest,
          steering: segment.steering,
          leaves: segment.leaves.map((leaf) => [leaf.action, leaf.status, leaf.sequences.length]),
        })),
        gates: gates.map((gate) => [gate.gateName, gate.passed]),
        completions: (await completionRows()).map((row) => row.data),
      };
    };

    const plain = await observe([passingClaim(), secondClaim()]);
    store.close();
    await rmrfAsync(stateDir);
    await openSeededStore(true);
    await prepareDelegatingCapsule();
    const chosen = await observe([choosing(passingClaim(), CHOICE), choosing(secondClaim(), ORDER_CHOICE)]);

    expect(plain.outcome).toBe('settled');
    expect(chosen.outcome).toBe('accepted-with-rationale');
    expect(plain.segments).toHaveLength(2);
    expect((plain.segments as { steering?: unknown }[]).map((segment) => segment.steering)).toEqual([
      { riskTier: 'medium', boundaryTouching: false, source: 'capsule' },
      { riskTier: 'medium', boundaryTouching: false, source: 'capsule' },
    ]);
    const expectedLeaves = [
      ['check_contract_drift', 'passed', expect.any(Number)],
      ['check_mock_boundary', 'passed', expect.any(Number)],
      ['check_integration_suite', 'passed', expect.any(Number)],
      ['check_static_analysis', 'passed', expect.any(Number)],
      ['task_complete', 'passed', expect.any(Number)],
    ];
    expect((plain.segments as { leaves: unknown[] }[]).map((segment) => segment.leaves)).toEqual([
      expectedLeaves, expectedLeaves,
    ]);
    expect(plain.completions).toHaveLength(2);
    expect({ ...chosen, outcome: plain.outcome }).toEqual(plain);
  });

  /**
   * The second task fails its static analysis even though its claim records a choice.
   * The batch needs a correction after accepting the task that passed.
   *
   * The record names the choice of the task that passed, and not that of the unresolved task.
   * The bundle keeps both. The correction claims the unresolved task after its gate passes. Its
   * record names the choice of that task alone.
   */
  it('Settle_ARationaleOnATaskWhoseVerificationFails_DoesNotCompleteTheTask', async () => {
    const receipt = receiptOf(
      await settle(batch('batch-rationale-halt', [choosing(passingClaim(), CHOICE), choosing(secondClaim(), ORDER_CHOICE)])),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(findingsOf(receipt)).toEqual([['verification-failed', SECOND_TASK, 'claims[1]']]);
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(receipt.unresolved?.map((task) => [task.taskId, task.cause, task.failedLeaf])).toEqual([
      [SECOND_TASK, 'verification-failed', 'check_static_analysis'],
    ]);
    expect(tracesOf(receipt)).toEqual([
      ['task-verify', 'verified'],
      [SECOND_TASK, 'failed'],
    ]);
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify']);

    const [first] = await records();
    expect(first?.outcome).toBe('corrective-capsule');
    expect(first?.unresolvedTasks).toStrictEqual([{ taskId: SECOND_TASK, cause: 'verification-failed' }]);
    expect(first?.rationales).toStrictEqual([{ taskId: 'task-verify', delegatedDecision: 'implementation-approach' }]);
    expect((await bundleOf(receipt)).claims.map((claim) => claim.rationale)).toStrictEqual([[CHOICE], [ORDER_CHOICE]]);

    await seedPassingStaticAnalysis(SECOND_TASK);
    const corrected = receiptOf(await settle(batch('batch-rationale-halt:correction', [choosing(secondClaim(), ORDER_CHOICE)])));
    expect(corrected.outcome).toBe('accepted-with-rationale');
    expect(tracesOf(corrected)).toEqual([
      ['task-verify', 'already-complete'],
      [SECOND_TASK, 'verified'],
    ]);
    expect((await records())[1]?.rationales).toStrictEqual([{ taskId: SECOND_TASK, delegatedDecision: 'execution-order' }]);
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify', SECOND_TASK]);
  });

  /**
   * One claim records a choice and the other reports its task as blocked. The blocked task
   * decides the outcome, and the choice of the task that passed is still on the record.
   * A correction with no rationale then settles, because its batch records no choice.
   */
  it('Settle_ARationaleBesideABlockedTask_NeedsACorrectionAndTheRecordStillNamesTheChoice', async () => {
    const receipt = receiptOf(
      await settle(
        batch('batch-rationale-blocked', [
          choosing(passingClaim(), CHOICE),
          { taskId: SECOND_TASK, status: 'blocked', reason: 'the schema migration is not merged' },
        ]),
      ),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(receipt.unresolved).toStrictEqual([{ taskId: SECOND_TASK, cause: 'task-blocked' }]);
    expect((await records())[0]?.rationales).toStrictEqual([
      { taskId: 'task-verify', delegatedDecision: 'implementation-approach' },
    ]);

    await seedPassingStaticAnalysis(SECOND_TASK);
    const corrected = receiptOf(await settle(batch('batch-rationale-blocked:correction', [secondClaim()])));
    expect(corrected.outcome).toBe('settled');
    expect((await records())[1]).not.toHaveProperty('rationales');
  });

  /**
   * The choice names an escalation boundary of the capsule, which is not a delegated decision.
   * The batch is rejected with one finding that has the id as its subject. Nothing is verified,
   * no task completes, and the record names no choice. The bundle keeps the claim as it came.
   *
   * The base capsule gives no id to its delegated decision, so it admits no rationale at all.
   * A new batch that names a delegated decision is accepted with rationale.
   */
  it('Settle_ARationaleThatNamesADecisionTheCapsuleDoesNotDelegate_RejectsTheBatchAndVerifiesNothing', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const receipt = receiptOf(
      await settle(batch('batch-not-delegated', [choosing(passingClaim(), CHOICE, OUTSIDE_CHOICE), secondClaim()])),
    );
    expect(receipt.outcome).toBe('rejected');
    expect(findingsOf(receipt)).toEqual([
      ['rationale-not-delegated', 'published-contract-change', 'claims[0].rationale[1].delegatedDecision'],
    ]);
    expect(receipt.findings[0]?.message).toContain('"execution-order", "implementation-approach"');
    expect(receipt.acceptedTasks).toEqual([SECOND_TASK]);
    expect(receipt.verification).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await completionRows()).toEqual([]);

    const [row] = await records();
    expect(row?.outcome).toBe('rejected');
    expect(row?.findingCounts).toEqual([{ kind: 'rationale-not-delegated', count: 1 }]);
    expect(row).not.toHaveProperty('rationales');
    expect((await bundleOf(receipt)).claims[0]?.rationale).toStrictEqual([CHOICE, OUTSIDE_CHOICE]);

    const onTheBaseCapsule = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-no-ids', claims: [choosing(passingClaim(), CHOICE)] }),
    );
    expect(onTheBaseCapsule.outcome).toBe('rejected');
    expect(findingsOf(onTheBaseCapsule)).toEqual([
      ['rationale-not-delegated', 'implementation-approach', 'claims[0].rationale[0].delegatedDecision'],
    ]);
    expect(onTheBaseCapsule.findings[0]?.message).toContain('It gives no id to a delegated decision');
    expect(await completionRows()).toEqual([]);

    const corrected = receiptOf(
      await settle(batch('batch-not-delegated:correction', [choosing(passingClaim(), CHOICE), secondClaim()])),
    );
    expect(corrected.outcome).toBe('accepted-with-rationale');
  });

  /**
   * The plan of this capsule holds one delegated decision. A choice that names it is accepted with rationale,
   * and the bundle keeps the name on the entry. A choice that names a decision that the plan does not hold
   * rejects the batch with one finding at the name, and nothing is verified.
   * A capsule whose plan holds no decision refuses each name, and a choice with no name still settles on it.
   */
  it('Settle_ARationaleThatNamesAPlanDecision_IsJudgedAgainstThePinnedPlan', async () => {
    const planVersion = RATIONALE_VERSION + 2;
    await seedPrepared(delegatingCapsule(planVersion, 'low'), [], [{
      id: 'D-parser', question: 'How does the parser read the grammar?', default: 'A table drives it.',
      status: 'delegated', appliesTo: ['task-verify'], round: 1,
    }]);
    await seedPassingStaticAnalysis(SECOND_TASK);
    const onPlan = (batchId: string, claims: readonly unknown[]): Record<string, unknown> =>
      ({ ...batch(batchId, claims), capsuleVersion: planVersion });

    const outside = receiptOf(await settle(onPlan('batch-plan-outside', [
      choosing(passingClaim(), { ...CHOICE, decision: 'D-cache' }), secondClaim(),
    ])));
    expect(outside.outcome).toBe('rejected');
    expect(findingsOf(outside)).toEqual([['rationale-not-delegated', 'D-cache', 'claims[0].rationale[0].decision']]);
    expect(outside.findings[0]?.message).toContain('"D-parser"');
    expect(outside.verification).toEqual([]);
    expect(await completionRows()).toEqual([]);

    const named = { ...CHOICE, decision: 'D-parser' };
    const receipt = receiptOf(await settle(onPlan('batch-plan-named', [choosing(passingClaim(), named), secondClaim()])));
    expect(receipt.findings).toEqual([]);
    expect(receipt.outcome).toBe('accepted-with-rationale');
    expect((await bundleOf(receipt)).claims[0]?.rationale).toStrictEqual([named]);

    const noPlan = receiptOf(await settle(batch('batch-no-plan-decisions', [choosing(passingClaim(), named), secondClaim()])));
    expect(findingsOf(noPlan)).toEqual([['rationale-not-delegated', 'D-parser', 'claims[0].rationale[0].decision']]);
    expect(noPlan.findings[0]?.message).toContain('The plan holds no decision');
    const plain = receiptOf(await settle(batch('batch-no-plan-decisions:plain', [choosing(passingClaim(), CHOICE), secondClaim()])));
    expect(plain.outcome).toBe('accepted-with-rationale');
  });

  /**
   * The held round verifies nothing, so its record names no choice, and its bundle keeps the
   * claim with the choice. The decision round reads the claim back with its rationale.
   * An accepted decision verifies the batch, and the batch is accepted with rationale.
   * A rejected decision refuses a second batch, and the record of that round names no choice.
   */
  it('Settle_AHeldBatchWithARecordedChoice_IsAcceptedWithRationaleByTheDecisionThatAcceptsIt', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const claims = [choosing(passingClaim(), CHOICE), secondClaim()];
    const deciding = (batchId: string, held: SettlementReceipt, decision: string): Record<string, unknown> => ({
      featureId: STREAM,
      capsuleVersion: RATIONALE_VERSION,
      batchId,
      decisions: (held.pendingDeviations ?? []).map((pending) => ({
        deviationId: pending.deviationId,
        decision,
        actor: ACTOR,
        rationale: 'the decision of the reviewer',
      })),
    });

    const refusedHeld = receiptOf(await settle({ ...batch('batch-held-refused', claims), deviations: [DEVIATION] }));
    expect(refusedHeld.outcome).toBe('deviation-pending');
    const refused = receiptOf(await settle(deciding('batch-held-refused', refusedHeld, 'rejected')));
    expect(refused.outcome).toBe('rejected');
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);

    const held = receiptOf(await settle({ ...batch('batch-held-choice', claims), deviations: [DEVIATION] }));
    expect(held.outcome).toBe('deviation-pending');
    expect(held.acceptedTasks).toEqual([SECOND_TASK, 'task-verify']);
    expect(held.verification).toEqual([]);
    expect((await bundleOf(held)).claims[0]?.rationale).toStrictEqual([CHOICE]);

    const decided = receiptOf(await settle(deciding('batch-held-choice', held, 'accepted')));
    expect(decided.outcome).toBe('accepted-with-rationale');
    expect(decided.round).toBe(1);
    expect(decided.findings).toEqual([]);
    expect(tracesOf(decided)).toEqual([
      ['task-verify', 'verified'],
      [SECOND_TASK, 'verified'],
    ]);
    expect((await bundleOf(decided)).claims).toStrictEqual((await bundleOf(held)).claims);

    expect((await records()).map((record) => [record.batchId, record.outcome, record.round, record.rationales])).toStrictEqual([
      ['batch-held-refused', 'deviation-pending', undefined, undefined],
      ['batch-held-refused', 'rejected', 1, undefined],
      ['batch-held-choice', 'deviation-pending', undefined, undefined],
      ['batch-held-choice', 'accepted-with-rationale', 1, [{ taskId: 'task-verify', delegatedDecision: 'implementation-approach' }]],
    ]);

    const tail = (await store.query(STREAM)).length;
    expect(receiptOf(await settle(deciding('batch-held-choice', held, 'accepted')))).toEqual(decided);
    expect(await store.query(STREAM)).toHaveLength(tail);
  });

  /**
   * The rationale is part of the request when the claim carries one. A retry with the same
   * rationale gets the first receipt. The same batch id with another statement, another decision,
   * one more choice or no rationale is a different request, and it is refused.
   *
   * A batch that records no choice has the request digest of the same batch with an empty list.
   */
  it('Settle_TheRationaleOfAClaim_IsPartOfTheRequestOnlyWhenTheClaimCarriesOne', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const first = receiptOf(await settle(batch('batch-rationale-request', [choosing(passingClaim(), CHOICE), secondClaim()])));
    expect(first.outcome).toBe('accepted-with-rationale');
    const retry = receiptOf(
      await settle(batch('batch-rationale-request', [{ ...choosing(passingClaim(), { ...CHOICE }), status: 'completed' }, secondClaim()])),
    );
    expect(retry).toEqual(first);

    const changes = [
      choosing(passingClaim(), { ...CHOICE, statement: 'another statement' }),
      choosing(passingClaim(), { ...CHOICE, delegatedDecision: 'execution-order' }),
      choosing(passingClaim(), CHOICE, ORDER_CHOICE),
      choosing(passingClaim()),
      passingClaim(),
    ];
    for (const changed of changes) {
      const result = await settle(batch('batch-rationale-request', [changed, secondClaim()]));
      expect(result.success, JSON.stringify(changed)).toBe(false);
      expect(result.error?.code).toBe('OPERATION_DIGEST_MISMATCH');
    }
    expect(await records()).toHaveLength(1);

    const plain = receiptOf(await settle(batch('batch-no-rationale-request', [passingClaim(), secondClaim()])));
    expect(plain.outcome).toBe('settled');
    const spelledOut = receiptOf(
      await settle(batch('batch-no-rationale-request', [choosing(passingClaim()), choosing(secondClaim())])),
    );
    expect(spelledOut).toEqual(plain);
    expect(spelledOut.requestDigest).toBe(plain.requestDigest);
    expect(await records()).toHaveLength(2);
    expect((await records())[1]).not.toHaveProperty('rationales');
  });

  /**
   * The rules of a rationale and its evidence. A text of white space only breaks a rule.
   * A claim that breaks one makes the request invalid, and the call
   * fails before any effect. It leaves no row, no blob and no claim on the batch id. The same
   * batch id then takes a well-formed batch.
   */
  it('Settle_AClaimThatBreaksARationaleRule_IsRefusedAsInvalidInputBeforeAnyEffect', async () => {
    await seedPassingStaticAnalysis(SECOND_TASK);
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();
    const five = Array.from({ length: MAX_RATIONALE_ENTRIES_PER_CLAIM + 1 }, () => CHOICE);
    const broken: [Record<string, unknown>, string][] = [
      [{ ...secondClaim(), rationale: CHOICE }, 'claims[1].rationale must be an array of { delegatedDecision, statement }'],
      [choosing(secondClaim(), ...five), 'claims[1].rationale holds 5 entries, and a claim records at most 4 delegated choices'],
      [choosing(secondClaim(), 'implementation-approach'), 'claims[1].rationale[0] must be an object'],
      [choosing(secondClaim(), { statement: CHOICE.statement }), 'claims[1].rationale[0].delegatedDecision is required'],
      [
        choosing(secondClaim(), CHOICE, { delegatedDecision: 'execution-order' }),
        'claims[1].rationale[1].statement must be text of 1 to 280 characters',
      ],
      [
        choosing(secondClaim(), { ...CHOICE, statement: 'x'.repeat(MAX_RATIONALE_STATEMENT_LENGTH + 1) }),
        'claims[1].rationale[0].statement must be text of 1 to 280 characters',
      ],
      [
        choosing(secondClaim(), { ...CHOICE, statement: ' \t ' }),
        'claims[1].rationale[0].statement must be text of 1 to 280 characters, not only white space',
      ],
      [choosing(secondClaim(), { ...CHOICE, delegatedDecision: '  ' }), 'claims[1].rationale[0].delegatedDecision is required'],
      [choosing(secondClaim(), { ...CHOICE, decision: ' ' }), 'claims[1].rationale[0].decision must be the id of a decision of the plan'],
      [
        { ...secondClaim(), evidence: [{ kind: 'test', ref: ' ' }] },
        'claims[1].evidence[0].kind and claims[1].evidence[0].ref must each hold text that is not only white space',
      ],
      [
        { taskId: SECOND_TASK, status: 'blocked', reason: 'the migration is not merged', rationale: [CHOICE] },
        "claims[1] has the status 'blocked', so it carries no rationale",
      ],
      [
        { taskId: SECOND_TASK, status: 'failed', reason: 'the build broke', rationale: [CHOICE] },
        "claims[1] has the status 'failed', so it carries no rationale",
      ],
      [
        { taskId: SECOND_TASK, status: 'skipped', reason: 'no time', rationale: [CHOICE] },
        "claims[1] has the status 'skipped', so it carries no rationale",
      ],
    ];
    for (const [claim, reason] of broken) {
      const result = await settle(batch('batch-broken-rationale', [passingClaim(), claim]));
      expect(result.success, JSON.stringify(claim)).toBe(false);
      expect(result.error?.code).toBe('INVALID_INPUT');
      expect(result.error?.message).toContain(reason);
    }
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);

    const most = Array.from({ length: MAX_RATIONALE_ENTRIES_PER_CLAIM }, () => ({
      ...CHOICE,
      statement: 'x'.repeat(MAX_RATIONALE_STATEMENT_LENGTH),
    }));
    const wellFormed = receiptOf(
      await settle(batch('batch-broken-rationale', [passingClaim(), choosing(secondClaim(), ...most)])),
    );
    expect(wellFormed.outcome).toBe('accepted-with-rationale');
    expect((await records())[0]?.rationales).toStrictEqual([{ taskId: SECOND_TASK, delegatedDecision: 'implementation-approach' }]);
  });

  /**
   * The registered schema is the one that dispatch parses before the handler runs. It admits a
   * list of up to four choices on a claim, each with a statement of up to 280 characters. It
   * refuses a fifth choice, a longer statement, an empty text and an entry key that it does not
   * declare. It also refuses a text of white space only. One description says where the rationale goes and what it names.
   */
  it('Settle_TheRegisteredSchema_AdmitsARationaleAndBoundsIt', () => {
    const registered = settleActions.find((action) => action.name === 'settle');
    if (registered === undefined) throw new Error('the settle action is not registered');
    const admits = (claim: Record<string, unknown>): boolean =>
      registered.schema.safeParse(batch('batch-schema', [claim])).success;
    const longest = { ...CHOICE, statement: 'x'.repeat(MAX_RATIONALE_STATEMENT_LENGTH) };
    const repeated = (count: number): unknown[] => Array.from({ length: count }, () => longest);

    expect(admits(passingClaim())).toBe(true);
    expect(admits(choosing(passingClaim()))).toBe(true);
    expect(admits(choosing(passingClaim(), CHOICE, ORDER_CHOICE))).toBe(true);
    expect(admits(choosing(passingClaim(), ...repeated(MAX_RATIONALE_ENTRIES_PER_CLAIM)))).toBe(true);

    expect(admits(choosing(passingClaim(), ...repeated(MAX_RATIONALE_ENTRIES_PER_CLAIM + 1)))).toBe(false);
    expect(admits(choosing(passingClaim(), { ...CHOICE, statement: `${longest.statement}x` }))).toBe(false);
    expect(admits(choosing(passingClaim(), { ...CHOICE, statement: '' }))).toBe(false);
    expect(admits(choosing(passingClaim(), { ...CHOICE, delegatedDecision: '' }))).toBe(false);
    expect(admits(choosing(passingClaim(), { ...CHOICE, statement: '  ' }))).toBe(false);
    expect(admits(choosing(passingClaim(), { ...CHOICE, delegatedDecision: ' ' }))).toBe(false);
    expect(admits(choosing(passingClaim(), { ...CHOICE, decision: '\t' }))).toBe(false);
    expect(admits({ ...passingClaim(), evidence: [{ kind: ' ', ref: 'run-1' }] })).toBe(false);
    expect(registered.schema.safeParse({ ...batch('batch-schema', [passingClaim()]), batchId: ' ' }).success).toBe(false);
    expect(admits(choosing(passingClaim(), { delegatedDecision: 'execution-order' }))).toBe(false);
    expect(admits(choosing(passingClaim(), { ...CHOICE, grants: 'a waiver' }))).toBe(false);
    expect(admits({ ...passingClaim(), rationale: CHOICE })).toBe(false);

    const texts = descriptionsIn(zodToJsonSchema(registered.schema));
    const rationaleTexts = texts.filter((text) => text.includes('`delegatedDecisions`'));
    expect(rationaleTexts).toHaveLength(1);
    expect(rationaleTexts[0]).toContain('Completed claims only');
  });
});
