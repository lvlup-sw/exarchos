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
import {
BUNDLE_REF_FIELD
} from '../../../../src/events/bundle/digest-references.js';
import {
DesignRevisedData,
DeviationDecidedData,ExecutionSettledData,WorkflowPreparedData,
type DesignRevised
} from '../../../../src/events/schemas.js';
import { type ToolResult } from '../../../../src/format.js';
import { settleActions } from '../../../../src/registry/actions/orchestrate/settle.js';
import {
INTENT_EXECUTED_EVENT
} from '../../../../src/verbs/execute/executor.js';
import { decodeSettlementBundle } from '../../../../src/verbs/settle/settlement-bundle.js';
import {
type SettlementReceipt
} from '../../../../src/verbs/settle/types.js';
import {
STREAM,
baseValidCapsule,
worktreeOf,store,seedPassingStaticAnalysis,
seedPrepared,withVersion,openSeededStore,closeStore,
passingClaim,settle,
receiptOf,
bundleBlobCount,
settledRows,
completionRows,
rowsOf,
capsuleWithTask,
addingTask,seedPlan,withMaterialEnvelope,
revisions
} from '../../../helpers/capsule/settle-handler-fixture.js';

beforeEach(() => openSeededStore());

afterEach(closeStore);

/**
 * An accepted deviation of a kind that the pinned capsule lists as material revises the design. The
 * decision round that accepts it commits one `design.revised` row for all such deviations. The row
 * comes after the decision rows and before the closing record, whatever the verdict of the round.
 * The capsule of these tests admits two kinds and lists `invalidated-assumption` as material.
 */
describe('settle — the design revision a decision round records', () => {
  const MATERIAL_VERSION = 20;
  const MATERIAL = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };
  const OTHER_MATERIAL = { deviationKind: 'invalidated-assumption', statement: 'the branch was not main' };
  const CONTEXT = { deviationKind: 'missing-context', statement: 'the capsule did not name the port' };
  const ACTOR = 'human:reviewer';
  const RATIONALE = 'the assumption was wrong and the change is sound';

  type Answer = 'accepted' | 'rejected';

  beforeEach(async () => {
    await seedPrepared(withMaterialEnvelope(withVersion(baseValidCapsule(), MATERIAL_VERSION)), ['task-extra']);
  });

  async function hold(
    batchId: string,
    deviations: readonly Record<string, unknown>[],
    capsuleVersion: number = MATERIAL_VERSION,
    claims: readonly Record<string, unknown>[] = [passingClaim()],
  ): Promise<SettlementReceipt> {
    const receipt = receiptOf(await settle({ featureId: STREAM, capsuleVersion, batchId, claims, deviations }));
    expect(receipt.outcome).toBe('deviation-pending');
    return receipt;
  }

  function answers(
    held: SettlementReceipt,
    answerAtPosition: (position: number) => Answer = () => 'accepted',
  ): { deviationId: string; decision: Answer; actor: string; rationale: string }[] {
    return (held.pendingDeviations ?? []).map((pending, position) => ({
      deviationId: pending.deviationId,
      decision: answerAtPosition(position),
      actor: ACTOR,
      rationale: RATIONALE,
    }));
  }

  async function decide(
    batchId: string,
    decisions: unknown,
    capsuleVersion: number = MATERIAL_VERSION,
  ): Promise<ToolResult> {
    return settle({ featureId: STREAM, capsuleVersion, batchId, decisions });
  }

  /**
   * The row names the settle call, the batch, the two versions and the deviation. It sits directly
   * after the decision row and directly before the closing record, which is the tail of the receipt.
   * Its reference resolves to the bundle of the decision round, which holds the decision.
   */
  it('Settle_AnAcceptedMaterialDeviation_CommitsOneRevisionBetweenTheDecisionAndTheRecord', async () => {
    const held = await hold('batch-revised', [MATERIAL]);
    expect(await revisions()).toEqual([]);

    const decisions = answers(held);
    const decided = receiptOf(await decide('batch-revised', decisions));
    expect(decided.outcome).toBe('settled');

    const rows = await revisions();
    expect(rows).toHaveLength(1);
    const revision = rows[0];
    expect(revision?.data).toStrictEqual({
      operationId: decided.operationId,
      workflowId: held.capsule.workflowId,
      capsuleVersion: MATERIAL_VERSION,
      batchId: 'batch-revised',
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: [held.pendingDeviations?.[0]?.deviationId],
      affectedTasks: [],
      [BUNDLE_REF_FIELD]: decided.bundleRefs,
    });

    const decisionSequence = (await rowsOf('deviation.decided'))[0]?.sequence ?? Number.NaN;
    const recordSequence = (await rowsOf('execution.settled'))[1]?.sequence ?? Number.NaN;
    expect(revision?.sequence).toBe(decisionSequence + 1);
    expect(recordSequence).toBe(decisionSequence + 2);
    expect(decided.tailSequence).toBe(recordSequence);

    const digest = revision?.data.bundleRefs[0]?.digest;
    if (digest === undefined) throw new Error('the revision row references no bundle');
    const bundle = decodeSettlementBundle(await store.bundleStore.resolve(digest));
    expect(bundle.round).toBe(1);
    expect(bundle.decisions).toEqual(decisions);
  });

  /**
   * The receipt carries the two versions and the deviation ids of the row. The held receipt carries
   * no revision. The registered output schema declares the field, so it refuses a malformed one.
   */
  it('Settle_AnAcceptedMaterialDeviation_NamesTheRevisionOnItsReceipt', async () => {
    const held = await hold('batch-receipt', [MATERIAL]);
    expect(held).not.toHaveProperty('designRevision');

    const decided = receiptOf(await decide('batch-receipt', answers(held)));
    expect(decided.designRevision).toStrictEqual({
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: [held.pendingDeviations?.[0]?.deviationId],
    });
    const row = (await revisions())[0]?.data;
    expect(decided.designRevision).toStrictEqual({
      priorDesignVersion: row?.priorDesignVersion,
      nextDesignVersion: row?.nextDesignVersion,
      deviationIds: row?.deviationIds,
    });

    const schema = settleActions.find((action) => action.name === 'settle')?.outputSchema;
    if (schema === undefined) throw new Error('the settle action declares no output schema');
    const envelope = (data: unknown): Record<string, unknown> => ({
      success: true,
      data,
      _meta: {},
      _perf: { ms: 0, bytes: 0, tokens: 0 },
    });
    expect(schema.safeParse(envelope(decided)).success).toBe(true);
    const malformed = { ...decided, designRevision: { ...decided.designRevision, nextDesignVersion: 'two' } };
    expect(schema.safeParse(envelope(malformed)).success).toBe(false);
  });

  /**
   * The round accepts three material deviations and one that is not material. The one row names the
   * three ids in sorted order, which is not the order of the batch. Its tasks are the union of the
   * tasks of the three, so the task of the fourth deviation is absent.
   */
  it('Settle_SeveralAcceptedMaterialDeviations_AreOneRevisionNamingThemAllInSortedOrder', async () => {
    const held = await hold('batch-several', [
      { ...MATERIAL, affectedTasks: ['task-other'] },
      { ...OTHER_MATERIAL, affectedTasks: ['task-other', 'task-later'] },
      { deviationKind: 'invalidated-assumption', statement: 'the cache was cold' },
      { ...CONTEXT, affectedTasks: ['task-extra'] },
    ]);
    const pending = held.pendingDeviations ?? [];
    expect(pending.map((deviation) => deviation.deviationKind)).toEqual([
      'invalidated-assumption',
      'invalidated-assumption',
      'invalidated-assumption',
      'missing-context',
    ]);
    const materialIds = pending.slice(0, 3).map((deviation) => deviation.deviationId);
    const sortedIds = [...materialIds].sort();
    expect(materialIds).not.toEqual(sortedIds);

    const decided = receiptOf(await decide('batch-several', answers(held)));
    expect(decided.outcome).toBe('settled');
    expect(decided.adjudicated.decisions).toBe(4);
    expect(await rowsOf('deviation.decided')).toHaveLength(4);

    const rows = await revisions();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data.deviationIds).toEqual(sortedIds);
    expect(rows[0]?.data.affectedTasks).toEqual(['task-later', 'task-other']);
    expect(decided.designRevision).toStrictEqual({
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: sortedIds,
    });
  });

  /** The decision is recorded and the batch settles, so the absent row is not the result of a round that did nothing. */
  it('Settle_AnAcceptedNonMaterialDeviation_RevisesNothingAndItsReceiptCarriesNoRevision', async () => {
    const held = await hold('batch-context', [CONTEXT]);
    const decided = receiptOf(await decide('batch-context', answers(held)));
    expect(decided.outcome).toBe('settled');
    expect(decided.adjudicated.decisions).toBe(1);
    expect(await rowsOf('deviation.decided')).toHaveLength(1);
    expect(await completionRows()).toHaveLength(1);

    expect(await rowsOf('design.revised')).toEqual([]);
    expect(decided).not.toHaveProperty('designRevision');
  });

  it('Settle_ARejectedMaterialDecision_RevisesNothing', async () => {
    const held = await hold('batch-refused-material', [MATERIAL]);
    const decided = receiptOf(await decide('batch-refused-material', answers(held, () => 'rejected')));
    expect(decided.outcome).toBe('rejected');
    expect(decided.findings.map((finding) => finding.kind)).toEqual(['deviation-rejected']);
    expect((await rowsOf('deviation.decided')).map((row) => DeviationDecidedData.parse(row.data).decision)).toEqual([
      'rejected',
    ]);

    expect(await rowsOf('design.revised')).toEqual([]);
    expect(decided).not.toHaveProperty('designRevision');
  });

  /**
   * The rejected deviation refuses the batch, and the accepted one is still a recorded fact. The
   * row names the accepted deviation and its task only, and it keeps its place before the record.
   */
  it('Settle_ARoundThatAcceptsOneMaterialDeviationAndRejectsAnother_RevisesForTheAcceptedOneOnly', async () => {
    await seedPlan();
    const held = await hold('batch-mixed', [
      { ...MATERIAL, affectedTasks: ['task-later'] },
      { ...OTHER_MATERIAL, affectedTasks: ['task-other'] },
    ]);
    const acceptedId = held.pendingDeviations?.[0]?.deviationId;
    const decided = receiptOf(
      await decide('batch-mixed', answers(held, (position) => (position === 0 ? 'accepted' : 'rejected'))),
    );
    expect(decided.outcome).toBe('rejected');
    expect(decided.findings.map((finding) => finding.kind)).toEqual(['deviation-rejected']);
    expect(await completionRows()).toEqual([]);

    const rows = await revisions();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data.deviationIds).toEqual([acceptedId]);
    expect(rows[0]?.data.affectedTasks).toEqual(['task-later']);
    expect(decided.designRevision).toStrictEqual({
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: [acceptedId],
    });
    const decisionSequences = (await rowsOf('deviation.decided')).map((row) => row.sequence);
    expect(decisionSequences).toHaveLength(2);
    expect(rows[0]?.sequence).toBe(Math.max(...decisionSequences) + 1);
    expect(decided.tailSequence).toBe((rows[0]?.sequence ?? Number.NaN) + 1);
  });

  /**
   * The base capsule carries no list of material kinds, as a capsule that an earlier build prepared.
   * Its kind is the one that the other capsule lists as material, and the decision accepts it.
   */
  it('Settle_AnEnvelopeWithoutMaterialKinds_RevisesNothing', async () => {
    const capsule = withVersion(baseValidCapsule(), MATERIAL_VERSION + 1);
    expect(capsule.contracts.deviationEnvelope).not.toHaveProperty('materialDeviationKinds');
    await seedPrepared(capsule);
    const version = capsule.identity.capsuleVersion;
    const held = await hold('batch-older-capsule', [MATERIAL], version);
    const decided = receiptOf(await decide('batch-older-capsule', answers(held), version));
    expect(decided.outcome).toBe('settled');
    expect(decided.adjudicated.decisions).toBe(1);

    expect(await rowsOf('design.revised')).toEqual([]);
    expect(decided).not.toHaveProperty('designRevision');
  });

  /**
   * The envelope lists the kind as material and does not require approval. The first submission
   * settles with the deviation admitted, so no round decides it and nothing accepts it.
   */
  it('Settle_AnEnvelopeThatDoesNotRequireApproval_AdmitsWithoutADecisionAndRevisesNothing', async () => {
    const unapproved = withMaterialEnvelope(withVersion(baseValidCapsule(), 21), false);
    expect(unapproved.contracts.deviationEnvelope.materialDeviationKinds).toEqual(['invalidated-assumption']);
    await seedPrepared(unapproved);

    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 21,
        batchId: 'batch-unapproved',
        claims: [passingClaim()],
        deviations: [MATERIAL],
      }),
    );
    expect(receipt.outcome).toBe('settled');
    expect(receipt.round).toBe(0);
    expect(receipt.findings).toEqual([]);
    expect(receipt.adjudicated.deviations).toBe(1);
    expect(receipt.adjudicated.decisions).toBe(0);
    expect(receipt.pendingDeviations).toBeUndefined();
    expect(await completionRows()).toHaveLength(1);

    const late = await decide(
      'batch-unapproved',
      [{ deviationId: 'dev:000000000000000000000000', decision: 'accepted', actor: ACTOR, rationale: RATIONALE }],
      21,
    );
    expect(late.error?.code).toBe('BATCH_NOT_HELD');
    expect(await rowsOf('deviation.proposed')).toEqual([]);
    expect(await rowsOf('deviation.decided')).toEqual([]);
    expect(await rowsOf('design.revised')).toEqual([]);
    expect(receipt).not.toHaveProperty('designRevision');
  });

  /**
   * No gate is seeded for the claimed task, so its gate leaf refuses and the segment halts.
   * The halt leaves the task unresolved. The acceptance is the recorded fact, so the row stands.
   */
  it('Settle_AnAcceptedMaterialDeviationWhoseVerificationFails_StillRevisesTheDesign', async () => {
    await seedPrepared(withMaterialEnvelope(capsuleWithTask('task-unverified', 22)));
    const held = await hold(
      'batch-halted',
      [MATERIAL],
      22,
      [{ taskId: 'task-unverified', fields: { passed: true, worktreePath: worktreeOf('task-unverified') }, evidence: [] }],
    );
    expect(held).not.toHaveProperty('unresolved');
    const decided = receiptOf(await decide('batch-halted', answers(held), 22));
    expect(decided.outcome).toBe('corrective-capsule');
    expect(decided.acceptedTasks).toEqual([]);
    expect(decided.findings.map((finding) => [finding.kind, finding.subject])).toEqual([
      ['verification-failed', 'task-unverified'],
    ]);
    expect(decided.verification?.map((trace) => [trace.outcome, trace.failedLeaf])).toEqual([
      ['failed', 'check_static_analysis'],
    ]);
    expect(decided.unresolved).toStrictEqual([
      {
        taskId: 'task-unverified',
        cause: 'verification-failed',
        failedLeaf: 'check_static_analysis',
        operationId: decided.verification?.[0]?.operationId,
      },
    ]);
    expect(await completionRows()).toEqual([]);

    const rows = await revisions();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data).toMatchObject({
      batchId: 'batch-halted',
      capsuleVersion: 22,
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: [held.pendingDeviations?.[0]?.deviationId],
    });
    expect(decided.designRevision).toStrictEqual({
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: [held.pendingDeviations?.[0]?.deviationId],
    });
    const records = await rowsOf('execution.settled');
    expect(ExecutionSettledData.parse(records[0]?.data)).not.toHaveProperty('unresolvedTasks');
    expect(ExecutionSettledData.parse(records[1]?.data).outcome).toBe('corrective-capsule');
    expect(ExecutionSettledData.parse(records[1]?.data).unresolvedTasks).toStrictEqual([
      { taskId: 'task-unverified', cause: 'verification-failed' },
    ]);
    expect(records[1]?.sequence).toBe((rows[0]?.sequence ?? Number.NaN) + 1);
  });

  /**
   * The first submission is rejected, so no round decides its deviation and a decision finds nothing
   * held. The held batch at the end leaves one row, so the count is not zero by default.
   */
  it('Settle_ABatchRejectedForAnAffectedTask_LeavesNoRevision', async () => {
    await seedPlan();
    const rejected = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: MATERIAL_VERSION,
        batchId: 'batch-inadmissible',
        claims: [passingClaim()],
        deviations: [{ ...MATERIAL, affectedTasks: ['task-ghost'] }],
      }),
    );
    expect(rejected.outcome).toBe('rejected');
    expect(rejected.findings.map((finding) => finding.kind)).toEqual(['deviation-unknown-task']);
    expect(rejected).not.toHaveProperty('designRevision');
    const decision = await decide('batch-inadmissible', [
      { deviationId: 'dev:000000000000000000000000', decision: 'accepted', actor: ACTOR, rationale: RATIONALE },
    ]);
    expect(decision.error?.code).toBe('BATCH_NOT_HELD');
    expect(await rowsOf('design.revised')).toEqual([]);

    const held = await hold('batch-admissible', [{ ...MATERIAL, affectedTasks: ['task-later'] }]);
    receiptOf(await decide('batch-admissible', answers(held)));
    const rows = await revisions();
    expect(rows.map((row) => [row.data.batchId, row.data.affectedTasks])).toEqual([
      ['batch-admissible', ['task-later']],
    ]);
  });

  /** The replay returns the stored receipt. It appends no row and puts no blob in custody. */
  it('Settle_AReplayedMaterialDecision_ReturnsTheSameRevisionAndAppendsNothing', async () => {
    const held = await hold('batch-replayed-revision', [MATERIAL]);
    const decisions = answers(held);
    const first = receiptOf(await decide('batch-replayed-revision', decisions));
    expect(first.designRevision).toBeDefined();
    const blobs = await bundleBlobCount();
    const tail = (await store.query(STREAM)).length;

    const replayed = receiptOf(await decide('batch-replayed-revision', decisions));
    expect(replayed).toEqual(first);
    expect(replayed.designRevision).toStrictEqual(first.designRevision);
    expect(await rowsOf('design.revised')).toHaveLength(1);
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);
  });

  /**
   * Two batches are held while the stream is at design version 1. The second decision does all of
   * its work outside the write transaction. Then the first decision commits in full, directly
   * before the transaction of the second opens. A prior version that the second read at any earlier
   * point is 1, and it records version 2 a second time. The second reads the stream inside its
   * transaction, so it counts the row of the first. The appender is the real one.
   */
  it('Settle_ARevisionCommittedWhileThisOneAdjudicates_IsCountedByTheNext', async () => {
    const first = await hold('batch-race-first', [MATERIAL]);
    const second = await hold('batch-race-second', [OTHER_MATERIAL]);
    expect(await rowsOf('design.revised')).toEqual([]);

    const appender = store.getAppender();
    const commit = appender.decideOnce.bind(appender);
    let interleaved = 0;
    const staged = vi.spyOn(appender, 'decideOnce').mockImplementation(
      async (operationId, requestDigest, closure) => {
        if (interleaved === 0 && operationId.startsWith('settle:')) {
          interleaved += 1;
          const committed = receiptOf(await decide('batch-race-first', answers(first)));
          expect(committed.designRevision).toMatchObject({ priorDesignVersion: 1, nextDesignVersion: 2 });
        }
        return commit(operationId, requestDigest, closure);
      },
    );
    const counted = receiptOf(await decide('batch-race-second', answers(second)));
    staged.mockRestore();

    expect(interleaved).toBe(1);
    expect(counted.outcome).toBe('settled');
    expect(counted.designRevision).toMatchObject({ priorDesignVersion: 2, nextDesignVersion: 3 });
    const rows = await revisions();
    expect(rows.map((row) => [row.data.batchId, row.data.priorDesignVersion, row.data.nextDesignVersion])).toEqual([
      ['batch-race-first', 1, 2],
      ['batch-race-second', 2, 3],
    ]);
    const records = await rowsOf('execution.settled');
    expect(counted.tailSequence).toBe(records.at(-1)?.sequence);
    expect(rows[1]?.sequence).toBe(counted.tailSequence - 1);
  });

  /**
   * An invalid revision arrives after the new hold. Settlement refuses the decision before the
   * verifier can run, leaving the hold and existing proof unchanged.
   */
  it('Settle_ARevisingDecisionOnAStreamWithADamagedRevisionRow_FailsBeforeAnyTaskCompletes', async () => {
    const SECOND_VERSION = 23;
    const SECOND_TASK = 'task-second';
    const first = await hold('batch-first', [MATERIAL]);
    expect(receiptOf(await decide('batch-first', answers(first))).designRevision).toMatchObject({ nextDesignVersion: 2 });
    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify']);

    const [real] = await revisions();
    if (real === undefined) throw new Error('the first round committed no revision');
    const { nextDesignVersion, ...withoutVersion } = real.data;
    expect(nextDesignVersion).toBe(2);
    expect(DesignRevisedData.safeParse(withoutVersion).success).toBe(false);
    await seedPassingStaticAnalysis(SECOND_TASK);
    await seedPrepared(withMaterialEnvelope(capsuleWithTask(SECOND_TASK, SECOND_VERSION)));
    const held = await hold('batch-second', [OTHER_MATERIAL], SECOND_VERSION, [
      { taskId: SECOND_TASK, fields: { passed: true, worktreePath: worktreeOf(SECOND_TASK) }, evidence: [] },
    ]);
    await store.append(STREAM, { type: 'design.revised', data: withoutVersion });
    expect(await rowsOf('design.revised')).toHaveLength(2);
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();

    const refused = await decide('batch-second', answers(held), SECOND_VERSION);
    expect(refused.error).toMatchObject({ code: 'SEGMENT_INPUT_REFUSED', message: expect.stringContaining('nextDesignVersion') });

    expect((await completionRows()).map((row) => row.data.taskId)).toEqual(['task-verify']);
    expect((await rowsOf(INTENT_EXECUTED_EVENT)).map((row) => (row.data as { outcome?: string }).outcome)).toEqual([
      'committed',
    ]);
    expect((await settledRows()).map((row) => [row.data.batchId, row.data.outcome, row.data.round])).toEqual([
      ['batch-first', 'deviation-pending', undefined],
      ['batch-first', 'settled', 1],
      ['batch-second', 'deviation-pending', undefined],
    ]);
    expect(await rowsOf('design.revised')).toHaveLength(2);
    expect(await rowsOf('deviation.decided')).toHaveLength(1);
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);
  });
});

/**
 * A design revision names the unfinished tasks that an accepted deviation changes. A capsule
 * compiled before the revision holds the earlier terms of such a task. Thus a claim for the task
 * under that capsule gives its batch the outcome `recompile-required`, and nothing is verified.
 *
 * Each revision here comes from a real decision round, so its row references a bundle in custody.
 * A batch on the revising capsule is held for a material deviation that names the tasks, and a
 * decision accepts it. That batch claims a task that no other capsule holds.
 * One case also appends a damaged copy of such a row, to show that the lookup does not skip it.
 */
describe('settle — a claim that a later revision supersedes', () => {
  const REVISING_VERSION = 30;
  const REVISING_TASK = 'task-revising';
  const SIBLING_TASK = 'task-sibling';
  const SUPERSEDED = 'claim-superseded-by-revision';
  const DEVIATION = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };
  const ACTOR = 'human:reviewer';
  const RATIONALE = 'the assumption was wrong and the change is sound';

  beforeEach(async () => {
    await seedPlan();
    await seedPassingStaticAnalysis(REVISING_TASK);
    await seedPrepared(withMaterialEnvelope(capsuleWithTask(REVISING_TASK, REVISING_VERSION)));
  });

  function claimFor(taskId: string): Record<string, unknown> {
    return { taskId, fields: { passed: true, worktreePath: worktreeOf(taskId) }, evidence: [] };
  }

  function requiringBoth(taskId: string, capsuleVersion: number): RemitCapsuleV1 {
    const capsule = capsuleWithTask(taskId, capsuleVersion);
    return {
      ...capsule,
      settlementContract: { ...capsule.settlementContract, requiredResults: ['task-verify', taskId] },
    };
  }

  function accepting(
    held: SettlementReceipt,
  ): { deviationId: string; decision: 'accepted'; actor: string; rationale: string }[] {
    return (held.pendingDeviations ?? []).map((pending) => ({
      deviationId: pending.deviationId,
      decision: 'accepted',
      actor: ACTOR,
      rationale: RATIONALE,
    }));
  }

  function findingsOf(receipt: SettlementReceipt): string[][] {
    return receipt.findings.map((finding) => [finding.kind, finding.subject, finding.at]);
  }

  async function completedTasks(): Promise<unknown[]> {
    return (await completionRows()).map((row) => row.data.taskId).sort();
  }

  async function preparedSequence(capsuleVersion: number): Promise<number> {
    const row = (await rowsOf('workflow.prepared')).find(
      (prepared) => WorkflowPreparedData.parse(prepared.data).capsuleVersion === capsuleVersion,
    );
    if (row === undefined) throw new Error(`no prepared record for capsule v${capsuleVersion}`);
    return row.sequence;
  }

  async function proposeRevision(
    batchId: string, affectedTasks: readonly string[], capsuleVersion = REVISING_VERSION,
  ): Promise<SettlementReceipt> {
    const held = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion,
        batchId,
        claims: [claimFor(REVISING_TASK)],
        deviations: [{ ...DEVIATION, affectedTasks }],
      }),
    );
    expect(held.outcome).toBe('deviation-pending');
    return held;
  }

  async function acceptRevision(
    batchId: string,
    held: SettlementReceipt,
  ): Promise<{ readonly sequence: number; readonly data: DesignRevised }> {
    const decided = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: held.capsule.capsuleVersion, batchId, decisions: accepting(held) }),
    );
    expect(decided.outcome).toBe('settled');
    const row = (await revisions()).at(-1);
    if (row === undefined || row.data.batchId !== batchId) {
      throw new Error(`the decision of '${batchId}' committed no revision`);
    }
    const digest = row.data.bundleRefs[0]?.digest;
    if (digest === undefined) throw new Error('the revision row references no bundle');
    expect(await store.bundleStore.has(digest)).toBe('ok');
    return row;
  }

  async function revise(
    batchId: string,
    affectedTasks: readonly string[],
    capsuleVersion = REVISING_VERSION,
  ): Promise<{ readonly sequence: number; readonly data: DesignRevised }> {
    return acceptRevision(batchId, await proposeRevision(batchId, affectedTasks, capsuleVersion));
  }

  async function acceptRevisionAsAnEarlierBuild(
    batchId: string,
    held: SettlementReceipt,
  ): Promise<{ readonly sequence: number; readonly data: DesignRevised }> {
    const settlement = {
      operationId: `settle:decided-by-an-earlier-build-${batchId}`,
      workflowId: held.capsule.workflowId,
      capsuleVersion: held.capsule.capsuleVersion,
      batchId,
    };
    const decisions = accepting(held);
    for (const decision of decisions) {
      await store.append(STREAM, {
        type: 'deviation.decided',
        data: DeviationDecidedData.parse({ ...settlement, ...decision }),
      });
    }
    const priorDesignVersion = (await revisions()).at(-1)?.data.nextDesignVersion ?? 1;
    await store.append(STREAM, {
      type: 'design.revised',
      data: DesignRevisedData.parse({
        ...settlement,
        priorDesignVersion,
        nextDesignVersion: priorDesignVersion + 1,
        deviationIds: decisions.map((decision) => decision.deviationId).sort(),
        affectedTasks: [...new Set((held.pendingDeviations ?? []).flatMap((pending) => pending.affectedTasks ?? []))].sort(),
        [BUNDLE_REF_FIELD]: held.bundleRefs,
      }),
    });
    const row = (await revisions()).at(-1);
    if (row === undefined || row.data.batchId !== batchId) {
      throw new Error(`the appends for '${batchId}' left no revision`);
    }
    return row;
  }

  /**
   * The base capsule was prepared before the revision that names its task. The finding names the
   * design version of the revision and says to prepare again. The refusal leaves the settlement
   * record of a batch that needs a recompile and its bundle, and nothing else.
   */
  it('Settle_AClaimForATaskALaterRevisionNamed_IsRefusedUnderTheEarlierCapsule', async () => {
    const revision = await revise('batch-revising', ['task-verify']);
    expect(revision.data).toMatchObject({
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      affectedTasks: ['task-verify'],
    });
    expect(await preparedSequence(7)).toBeLessThan(revision.sequence);
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();

    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-earlier', claims: [passingClaim()] }),
    );
    expect(receipt.outcome).toBe('recompile-required');
    expect(findingsOf(receipt)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
    expect(receipt.findings[0]?.message).toContain('design version 2');
    expect(receipt.findings[0]?.message).toContain('capsule v7');
    expect(receipt.findings[0]?.message).toContain('prepare again');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.verification).toEqual([]);
    expect(receipt).not.toHaveProperty('designRevision');
    expect(receipt).not.toHaveProperty('unresolved');

    expect(await store.query(STREAM)).toHaveLength(tail + 1);
    expect(await bundleBlobCount()).toBe(blobs + 1);
    const record = ExecutionSettledData.parse((await settledRows()).at(-1)?.data);
    expect(record).not.toHaveProperty('unresolvedTasks');
    expect(record).toMatchObject({
      batchId: 'batch-earlier',
      capsuleVersion: 7,
      outcome: 'recompile-required',
      findingCounts: [{ kind: SUPERSEDED, count: 1 }],
    });
    expect(await completedTasks()).toEqual([REVISING_TASK]);
  });

  /**
   * The second revision names another task, so the finding still names the first revision and not
   * the design version of the stream. The third revision names the task again, and the finding
   * then names the third.
   */
  it('Settle_ATaskThatTwoLaterRevisionsName_IsRefusedForTheLatestOfThem', async () => {
    await revise('batch-revising-first', ['task-verify']);
    await revise('batch-revising-second', ['task-later']);
    const afterTwo = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-after-two', claims: [passingClaim()] }),
    );
    expect(findingsOf(afterTwo)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
    expect(afterTwo.findings[0]?.message).toContain('design version 2');

    const third = await revise('batch-revising-third', ['task-other', 'task-verify']);
    expect(third.data.nextDesignVersion).toBe(4);
    const afterThree = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-after-three', claims: [passingClaim()] }),
    );
    expect(findingsOf(afterThree)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
    expect(afterThree.findings[0]?.message).toContain('design version 4');
  });

  /**
   * The capsule requires two tasks, and the revision names one of them. The shape pass admits the
   * claim of the sibling, and its gate is seeded. Thus only the stale finding of the batch keeps the
   * sibling from its verification and its completion.
   */
  it('Settle_ASiblingOfANamedTask_IsNotVerifiedWhenTheBatchNeedsARecompile', async () => {
    await seedPassingStaticAnalysis(SIBLING_TASK);
    await seedPrepared(withMaterialEnvelope(addingTask(requiringBoth(SIBLING_TASK, 31), REVISING_TASK)));
    await revise('batch-revising', ['task-verify'], 31);
    const segments = (await rowsOf(INTENT_EXECUTED_EVENT)).length;

    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 31,
        batchId: 'batch-with-a-sibling',
        claims: [passingClaim(), claimFor(SIBLING_TASK)],
      }),
    );
    expect(receipt.outcome).toBe('recompile-required');
    expect(findingsOf(receipt)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
    expect(receipt.acceptedTasks).toEqual([SIBLING_TASK]);
    expect(receipt.verification).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(segments);
    expect(await completedTasks()).toEqual([REVISING_TASK]);
  });

  it('Settle_ABatchOmittingAnUnfinishedRevisedTask_LeavesThatTaskUnverified', async () => {
    await seedPassingStaticAnalysis(SIBLING_TASK);
    await seedPrepared(withMaterialEnvelope(addingTask(requiringBoth(SIBLING_TASK, 31), REVISING_TASK)));
    await revise('batch-revising', ['task-verify'], 31);
    const segments = (await rowsOf(INTENT_EXECUTED_EVENT)).length;

    const receipt = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 31,
        batchId: 'batch-omits-the-named-task',
        claims: [claimFor(SIBLING_TASK)],
      }),
    );
    expect(receipt.outcome).toBe('settled');
    expect(receipt.findings).toEqual([]);
    expect(receipt.acceptedTasks).toEqual([SIBLING_TASK]);
    expect(receipt.verification).toEqual([
      { taskId: REVISING_TASK, outcome: 'already-complete' },
      expect.objectContaining({ taskId: SIBLING_TASK, outcome: 'verified' }),
    ]);
    expect(receipt.phaseMove).toMatchObject({ kind: 'not-decided' });
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(segments + 1);
    expect(await completedTasks()).toEqual([REVISING_TASK, SIBLING_TASK]);
    expect(ExecutionSettledData.parse((await settledRows()).at(-1)?.data)).toMatchObject({
      batchId: 'batch-omits-the-named-task',
      outcome: 'settled',
      acceptedTasks: [SIBLING_TASK],
    });
  });

  /**
   * The revising batch is held while the named task is pending. The base capsule then settles the
   * task, and the decision records the revision after that. The stream stands for an earlier build,
   * so direct appends record that decision. A batch that omits the finished task
   * settles, because its recorded completion is the result. A batch on the same capsule that
   * claims the task needs a recompile, so the revision does name the task after that capsule.
   */
  it('Settle_AnUnclaimedFinishedTaskALaterRevisionNamed_NeedsNoClaim', async () => {
    await seedPassingStaticAnalysis(SIBLING_TASK);
    await seedPrepared(withMaterialEnvelope(addingTask(requiringBoth(SIBLING_TASK, 31), REVISING_TASK)));
    const proposed = await proposeRevision('batch-revising', ['task-verify'], 31);
    receiptOf(await settle({ featureId: STREAM, capsuleVersion: 31, batchId: 'batch-finishes-it', claims: [passingClaim()] }));
    const revision = await acceptRevisionAsAnEarlierBuild('batch-revising', proposed);
    expect(revision.data.affectedTasks).toEqual(['task-verify']);
    expect(await preparedSequence(31)).toBeLessThan(revision.sequence);

    const omitted = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 31,
        batchId: 'batch-omits-the-finished-task',
        claims: [claimFor(SIBLING_TASK)],
      }),
    );
    expect(omitted.outcome).toBe('settled');
    expect(omitted.findings).toEqual([]);
    expect(omitted.acceptedTasks).toEqual([SIBLING_TASK]);
    expect(omitted.verification?.map((trace) => [trace.taskId, trace.outcome])).toEqual([[SIBLING_TASK, 'verified']]);
    expect(await completedTasks()).toEqual([SIBLING_TASK, 'task-verify']);

    const claimed = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 31,
        batchId: 'batch-claims-the-finished-task',
        claims: [passingClaim(), claimFor(SIBLING_TASK)],
      }),
    );
    expect(claimed.outcome).toBe('recompile-required');
    expect(findingsOf(claimed)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
  });

  /**
   * The batch is held on the base capsule before the revision names its task. The decision accepts
   * the deviation, and the round adjudicates the held claims, so the batch needs a recompile. The base
   * capsule lists no material kind, so the round records its decision and no revision.
   */
  it('Settle_ADecisionRoundWhoseHeldClaimALaterRevisionNamed_NeedsARecompile', async () => {
    const held = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-held-earlier',
        claims: [passingClaim()],
        deviations: [DEVIATION],
      }),
    );
    expect(held.outcome).toBe('deviation-pending');
    expect(held.findings.map((finding) => finding.kind)).toEqual(['deviation-awaiting-approval']);
    await revise('batch-revising', ['task-verify']);

    const decided = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-held-earlier', decisions: accepting(held) }),
    );
    expect(decided.outcome).toBe('recompile-required');
    expect(decided.round).toBe(1);
    expect(findingsOf(decided)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
    expect(decided.findings[0]?.message).toContain('design version 2');
    expect(decided.adjudicated.decisions).toBe(1);
    expect(decided.verification).toEqual([]);
    expect(await completedTasks()).toEqual([REVISING_TASK]);

    const decisions = (await rowsOf('deviation.decided')).map((row) => DeviationDecidedData.parse(row.data));
    expect(decisions.map((row) => [row.batchId, row.decision])).toEqual([
      ['batch-revising', 'accepted'],
      ['batch-held-earlier', 'accepted'],
    ]);
    expect(await revisions()).toHaveLength(1);
    expect(decided).not.toHaveProperty('designRevision');
  });

  /**
   * The held batch carries a material deviation of its own, on a capsule that lists the kind. The
   * round needs a recompile for the superseded claim. The acceptance is still the recorded fact, so
   * the round commits its revision under the next version, directly before its closing record.
   */
  it('Settle_ADecisionRoundThatNeedsARecompileForASupersededClaim_StillRecordsItsRevision', async () => {
    await seedPrepared(withMaterialEnvelope(capsuleWithTask(REVISING_TASK, 33)));
    const held = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 33,
        batchId: 'batch-held-material',
        claims: [passingClaim()],
        deviations: [{ ...DEVIATION, affectedTasks: ['task-later'] }],
      }),
    );
    expect(held.outcome).toBe('deviation-pending');
    const ownDeviationId = held.pendingDeviations?.[0]?.deviationId;
    await revise('batch-revising', ['task-verify'], 33);

    const decided = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 33, batchId: 'batch-held-material', decisions: accepting(held) }),
    );
    expect(decided.outcome).toBe('recompile-required');
    expect(findingsOf(decided)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
    expect(decided.verification).toEqual([]);
    expect(await completedTasks()).toEqual([REVISING_TASK]);
    expect(decided.designRevision).toStrictEqual({
      priorDesignVersion: 2,
      nextDesignVersion: 3,
      deviationIds: [ownDeviationId],
    });

    const rows = await revisions();
    expect(rows.map((row) => [row.data.batchId, row.data.nextDesignVersion, row.data.affectedTasks])).toEqual([
      ['batch-revising', 2, ['task-verify']],
      ['batch-held-material', 3, ['task-later']],
    ]);
    const own = rows[1];
    expect(own?.data.operationId).toBe(decided.operationId);
    expect(own?.data.bundleRefs).toEqual(decided.bundleRefs);
    const digest = own?.data.bundleRefs[0]?.digest;
    if (digest === undefined) throw new Error('the revision row references no bundle');
    const bundle = decodeSettlementBundle(await store.bundleStore.resolve(digest));
    expect(bundle.outcome).toBe('recompile-required');
    expect(bundle.round).toBe(1);

    const closing = (await rowsOf('execution.settled')).at(-1);
    expect(ExecutionSettledData.parse(closing?.data)).toMatchObject({
      batchId: 'batch-held-material',
      outcome: 'recompile-required',
      round: 1,
      findingCounts: [{ kind: SUPERSEDED, count: 1 }],
    });
    expect(closing?.sequence).toBe((own?.sequence ?? Number.NaN) + 1);
    expect(decided.tailSequence).toBe(closing?.sequence);
  });

  /**
   * The revising batch is held while the task is pending. The base capsule then settles the task,
   * and only after that does the decision record the revision that names it. The stream stands for
   * an earlier build, so direct appends record that decision. The retry of the
   * settled batch gets its first receipt and appends nothing. The same claim as a new batch
   * needs a recompile, so the persisted claim answered the retry and the lookup did not.
   */
  it('Settle_AReplayUnderAnEarlierCapsule_IsStillAnswered', async () => {
    const proposed = await proposeRevision('batch-revising', ['task-verify']);
    const args = { featureId: STREAM, capsuleVersion: REVISING_VERSION, batchId: 'batch-settled-earlier', claims: [passingClaim()] };
    const first = receiptOf(await settle(args));
    expect(first.outcome).toBe('settled');
    const revision = await acceptRevisionAsAnEarlierBuild('batch-revising', proposed);
    expect(revision.data.affectedTasks).toEqual(['task-verify']);
    await seedPrepared(withVersion(baseValidCapsule(), REVISING_VERSION + 1));
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();

    const replayed = receiptOf(await settle(args));
    expect(replayed).toEqual(first);
    expect(replayed.outcome).toBe('settled');
    expect(replayed.findings).toEqual([]);
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);

    const fresh = receiptOf(await settle({ ...args, batchId: 'batch-fresh-earlier' }));
    expect(fresh.outcome).toBe('recompile-required');
    expect(findingsOf(fresh)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);
  });

  /**
   * Two capsules hold the same two tasks under the same terms. One was prepared before the revision
   * and one after it. The same claims need a recompile under the first and settle under the second,
   * which completes the named task and its sibling.
   */
  it('Settle_AClaimUnderACapsuleCompiledAfterTheRevision_Settles', async () => {
    await seedPassingStaticAnalysis(SIBLING_TASK);
    await seedPrepared(withMaterialEnvelope(addingTask(requiringBoth(SIBLING_TASK, 31), REVISING_TASK)));
    const revision = await revise('batch-revising', ['task-verify'], 31);
    await seedPrepared(requiringBoth(SIBLING_TASK, 32));
    expect(await preparedSequence(31)).toBeLessThan(revision.sequence);
    expect(await preparedSequence(32)).toBeGreaterThan(revision.sequence);
    const claims = [passingClaim(), claimFor(SIBLING_TASK)];

    const earlier = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 31, batchId: 'batch-on-the-earlier', claims }),
    );
    expect(earlier.outcome).toBe('recompile-required');
    expect(findingsOf(earlier)).toEqual([[SUPERSEDED, 'task-verify', 'claims[0].taskId']]);

    const later = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 32, batchId: 'batch-on-the-later', claims }),
    );
    expect(later.outcome).toBe('settled');
    expect(later.findings).toEqual([]);
    expect(later.acceptedTasks).toEqual([SIBLING_TASK, 'task-verify']);
    expect(later.verification?.map((trace) => [trace.taskId, trace.outcome])).toEqual([
      ['task-verify', 'verified'],
      [SIBLING_TASK, 'verified'],
    ]);
    expect(await completedTasks()).toEqual([REVISING_TASK, SIBLING_TASK, 'task-verify']);
  });

  it('Settle_ARevisionOfAnUnclaimedTask_LeavesOtherClaimsEligibleOnTheCurrentCapsule', async () => {
    const revision = await revise('batch-revising', ['task-later']);
    expect(revision.data.affectedTasks).toEqual(['task-later']);
    expect(await preparedSequence(REVISING_VERSION)).toBeLessThan(revision.sequence);

    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: REVISING_VERSION, batchId: 'batch-not-named', claims: [passingClaim()] }),
    );
    expect(receipt.outcome).toBe('settled');
    expect(receipt.findings).toEqual([]);
    expect(receipt.acceptedTasks).toEqual(['task-verify']);
    expect(await completedTasks()).toEqual([REVISING_TASK, 'task-verify']);
  });

  /**
   * The real revision names a task that the base capsule does not hold. The stream then gets a
   * copy of its row that names the claimed task and lacks its next version, so the row schema refuses it.
   * A lookup that skips the copy finds no revision for the claimed task, and the claim settles.
   * The lookup throws on the copy. The call fails with no settlement record, no completion and no blob.
   */
  it('Settle_ADamagedLaterRevisionRow_FailsTheClaimRatherThanSettlingIt', async () => {
    const revision = await revise('batch-revising', ['task-later']);
    const { nextDesignVersion, ...withoutVersion } = revision.data;
    expect(nextDesignVersion).toBe(2);
    const damaged = { ...withoutVersion, affectedTasks: ['task-verify'] };
    expect(DesignRevisedData.safeParse(damaged).success).toBe(false);
    expect(DesignRevisedData.safeParse({ ...damaged, nextDesignVersion }).success).toBe(true);
    const appended = await store.append(STREAM, { type: 'design.revised', data: damaged });
    expect(await preparedSequence(7)).toBeLessThan(appended.sequence);
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();

    const refused = await settle({ featureId: STREAM, capsuleVersion: 7, batchId: 'batch-after-the-damage', claims: [passingClaim()] });
    expect(refused.error).toMatchObject({ code: 'SEGMENT_INPUT_REFUSED', message: expect.stringContaining('nextDesignVersion') });

    expect(await store.query(STREAM)).toHaveLength(tail);
    expect((await settledRows()).map((row) => row.data.batchId)).not.toContain('batch-after-the-damage');
    expect(await completedTasks()).toEqual([REVISING_TASK]);
    expect(await bundleBlobCount()).toBe(blobs);
  });
});
