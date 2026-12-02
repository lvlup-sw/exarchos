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

import { baseValidCapsule as corpusCapsule } from '../../../helpers/capsule/remit-capsule-fixtures.js';
import {
BUNDLE_REF_FIELD
} from '../../../../src/events/bundle/digest-references.js';
import {
DesignRevisedData,
DeviationDecidedData,
DeviationProposedData,
ExecutionSettledData,
OrchestrateIntentExecutedData
} from '../../../../src/events/schemas.js';
import { toEnvelope,type ToolResult } from '../../../../src/format.js';
import { requestDigest as canonicalRequestDigest } from '../../../../src/contract/request-context.js';
import { validateAgainstActionSchema } from '../../../../src/contract/action-request.js';
import { capResponse } from '../../../../src/dispatch/core/response-economy.js';
import { findActionInRegistry } from '../../../../src/registry.js';
import { settleActions } from '../../../../src/registry/actions/orchestrate/settle.js';
import { zodToJsonSchema } from '../../../../src/utils/json-schema.js';
import {
INTENT_EXECUTED_EVENT
} from '../../../../src/verbs/execute/executor.js';
import { resolveWorkflowState } from '../../../../src/verbs/resolve-state.js';
import {
SETTLEMENT_OUTCOME_RULES,
SETTLEMENT_OUTCOMES,
outcomeVerifies,
type SettlementOutcome
} from '../../../../src/verbs/settle/adjudicate.js';
import {
deviationIdOf
} from '../../../../src/verbs/settle/handler.js';
import { summarizeSettlementReceipt } from '../../../../src/verbs/settle/economy.js';
import { decodeSettlementBundle } from '../../../../src/verbs/settle/settlement-bundle.js';
import {
MAX_AFFECTED_TASKS_PER_DEVIATION,
MAX_DEVIATIONS_PER_BATCH,
type SettlementReceipt,
} from '../../../../src/verbs/settle/types.js';
import {
STREAM,
baseValidCapsule,
worktreeOf,store,seededBlobs,seedPassingStaticAnalysis,
seedPrepared,withVersion,
withBuiltInDelegatedDecisions,
openSeededStore,closeStore,
passingClaim,
failingClaim,settle,
receiptOf,
bundleBlobCount,
settledRows,
completionRows,
rowsOf,
capsuleWithTask,PLAN,
verifyPendingPlanTask,
seedPlan,
resolvedTasks,
bundleOf,
withMaterialEnvelope,
revisions,
descriptionsIn
} from '../../../helpers/capsule/settle-handler-fixture.js';

beforeEach(() => openSeededStore());

afterEach(closeStore);

/**
 * A held batch waits for decisions on its deviations. The settle call with the decisions is the
 * second round of the same batch. It takes its own claim on the same key and reads the held
 * claims back from custody.
 */
describe('settle — the decision round', () => {
  const DEVIATION = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };
  const ACTOR = 'human:reviewer';
  const RATIONALE = 'the assumption was wrong and the workaround is sound';

  async function hold(
    batchId: string,
    deviations: readonly Record<string, unknown>[] = [DEVIATION],
  ): Promise<SettlementReceipt> {
    const receipt = receiptOf(
      await settle({ featureId: STREAM, capsuleVersion: 7, batchId, claims: [passingClaim()], deviations }),
    );
    expect(receipt.outcome).toBe('deviation-pending');
    return receipt;
  }

  function decisionsFor(
    held: SettlementReceipt,
    decision: 'accepted' | 'rejected',
  ): { deviationId: string; decision: 'accepted' | 'rejected'; actor: string; rationale: string }[] {
    return (held.pendingDeviations ?? []).map((pending) => ({
      deviationId: pending.deviationId,
      decision,
      actor: ACTOR,
      rationale: RATIONALE,
    }));
  }

  async function decide(batchId: string, decisions: unknown): Promise<ToolResult> {
    return settle({ featureId: STREAM, capsuleVersion: 7, batchId, decisions });
  }

  /**
   * The receipt names the deviation under the same id, so a decision can answer it without a
   * restatement. The proposal comes before the record, and the record is the tail of the receipt.
   */
  it('Settle_AHeldBatch_ProposesWhatItWaitsOn_AheadOfTheRecordThatHoldsIt', async () => {
    const held = await hold('batch-held');
    expect(held.round).toBe(0);

    const proposed = await rowsOf('deviation.proposed');
    expect(proposed).toHaveLength(1);
    const data = DeviationProposedData.parse(proposed[0]?.data);
    expect(data.deviationId).toMatch(/^dev:[0-9a-f]{24}$/);
    expect(data).toMatchObject({
      operationId: held.operationId,
      workflowId: held.capsule.workflowId,
      capsuleVersion: 7,
      batchId: 'batch-held',
      ...DEVIATION,
    });
    expect(held.pendingDeviations).toEqual([{ deviationId: data.deviationId, ...DEVIATION }]);
    const records = await rowsOf('execution.settled');
    const recordSequence = records[0]?.sequence ?? Number.NaN;
    expect(proposed[0]?.sequence ?? Number.NaN).toBeLessThan(recordSequence);
    expect(held.tailSequence).toBe(recordSequence);
  });

  /**
   * The decision round verifies the held work, then records the decision and settlement.
   * Each round has its own claim and replays its own receipt.
   */
  it('Settle_AnAcceptedDecision_RecordsIt_VerifiesTheHeldWork_AndSettles', async () => {
    const held = await hold('batch-decided');
    const blobsWhileHeld = await bundleBlobCount();
    const decisions = decisionsFor(held, 'accepted');

    const decided = receiptOf(await decide('batch-decided', decisions));
    expect(decided.outcome).toBe('settled');
    expect(decided.round).toBe(1);
    expect(decided.acceptedTasks).toEqual(['task-verify']);
    expect(decided.adjudicated.decisions).toBe(1);
    expect(decided.decisions).toEqual(decisions);
    expect(decided.pendingDeviations).toBeUndefined();

    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
    expect(await completionRows()).toHaveLength(1);

    const rows = await rowsOf('deviation.decided');
    expect(rows).toHaveLength(1);
    expect(DeviationDecidedData.parse(rows[0]?.data)).toEqual({
      operationId: decided.operationId,
      workflowId: held.capsule.workflowId,
      capsuleVersion: 7,
      batchId: 'batch-decided',
      deviationId: held.pendingDeviations?.[0]?.deviationId,
      decision: 'accepted',
      actor: ACTOR,
      rationale: RATIONALE,
    });
    const records = await settledRows();
    expect(records.map((row) => [row.data.outcome, row.data.round])).toEqual([
      ['deviation-pending', undefined],
      ['settled', 1],
    ]);
    expect(decided.tailSequence).toBe((await rowsOf('execution.settled'))[1]?.sequence);
    expect(await bundleBlobCount()).toBe(blobsWhileHeld + 6);

    const heldAgain = receiptOf(
      await settle({
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-decided',
        claims: [passingClaim()],
        deviations: [DEVIATION],
      }),
    );
    expect(heldAgain).toEqual(held);
    expect(await settledRows()).toHaveLength(2);
  });

  it('Settle_ARejectedDecision_RecordsIt_AndRejectsTheBatchWithNothingRun', async () => {
    const held = await hold('batch-refused');
    const decided = receiptOf(await decide('batch-refused', decisionsFor(held, 'rejected')));
    expect(decided.outcome).toBe('rejected');
    expect(decided.round).toBe(1);
    expect(decided.findings.map((f) => f.kind)).toEqual(['deviation-rejected']);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await completionRows()).toEqual([]);
    const rows = await rowsOf('deviation.decided');
    expect(rows.map((row) => DeviationDecidedData.parse(row.data).decision)).toEqual(['rejected']);
    expect((await settledRows()).map((row) => row.data.outcome)).toEqual(['deviation-pending', 'rejected']);
  });

  it('Settle_AReplayedDecision_ReturnsThePersistedVerdictAndAppendsNothing', async () => {
    const held = await hold('batch-replayed-decision');
    const decisions = decisionsFor(held, 'accepted');
    const first = receiptOf(await decide('batch-replayed-decision', decisions));
    const blobs = await bundleBlobCount();

    const replayed = receiptOf(await decide('batch-replayed-decision', decisions));
    expect(replayed).toEqual(first);
    expect(await rowsOf('deviation.decided')).toHaveLength(1);
    expect(await settledRows()).toHaveLength(2);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
    expect(await bundleBlobCount()).toBe(blobs);
  });

  it('Settle_ADifferentDecisionOnADecidedBatch_IsRefused_AndTheFirstStands', async () => {
    const held = await hold('batch-decided-twice');
    receiptOf(await decide('batch-decided-twice', decisionsFor(held, 'accepted')));
    const again = await decide('batch-decided-twice', decisionsFor(held, 'rejected'));
    expect(again.success).toBe(false);
    expect(again.error?.code).toBe('OPERATION_DIGEST_MISMATCH');
    expect(again.error?.message).toContain('already decided');
    expect((await rowsOf('deviation.decided')).map((row) => DeviationDecidedData.parse(row.data).decision)).toEqual([
      'accepted',
    ]);
  });

  /**
   * A batch that was never submitted has nothing to decide. A settled batch is closed, and nothing waits for a decision.
   * The refusal for a batch that is not held names the call after its outcome, from the outcome rules.
   * No call follows a settled batch, so the refusal names no correction for it.
   * The settled batch comes after the first two, because a task that the stream shows complete leaves no task unresolved.
   * Then a later revision names the task, and the refusal for one more batch must hold the literal call to prepare.
   */
  it('Settle_ADecisionOnABatchThatIsNotHeld_IsRefusedBeforeAnyEffect', async () => {
    const decision = [{ deviationId: 'dev:000000000000000000000000', decision: 'accepted', actor: ACTOR, rationale: RATIONALE }];
    const unknown = await decide('batch-never-submitted', decision);
    expect(unknown.success).toBe(false);
    expect(unknown.error?.code).toBe('BATCH_NOT_HELD');
    expect(unknown.error?.message).toContain('has not been settled');

    const closedBatches: [string, Record<string, unknown>, SettlementOutcome][] = [
      ['batch-closed-corrective', { taskId: 'task-verify', status: 'blocked', reason: 'the store is down' }, 'corrective-capsule'],
      ['batch-closed-rejected', failingClaim(), 'rejected'],
      ['batch-closed', passingClaim(), 'settled'],
    ];
    for (const [batchId, claim, outcome] of closedBatches) {
      expect(receiptOf(await settle({ featureId: STREAM, capsuleVersion: 7, batchId, claims: [claim] })).outcome).toBe(outcome);
    }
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
        affectedTasks: ['task-verify'],
        [BUNDLE_REF_FIELD]: [{ artifactId: 'run-bundle:settlement-adjudication:batch-revised-by-hand:7', digest }],
      }),
    });
    const superseded: [string, Record<string, unknown>, SettlementOutcome] = [
      'batch-closed-superseded',
      passingClaim(),
      'recompile-required',
    ];
    expect(
      receiptOf(await settle({ featureId: STREAM, capsuleVersion: 7, batchId: superseded[0], claims: [superseded[1]] })).outcome,
    ).toBe(superseded[2]);
    closedBatches.push(superseded);
    const rows = await settledRows();
    const blobs = await bundleBlobCount();
    for (const [batchId, , outcome] of closedBatches) {
      const closed = await decide(batchId, decision);
      expect(closed.success).toBe(false);
      expect(closed.error?.code).toBe('BATCH_NOT_HELD');
      expect(closed.error?.message).toContain(`is ${outcome}, not held`);
      expect(closed.error?.message).toContain(`The call after \`${outcome}\`: ${SETTLEMENT_OUTCOME_RULES[outcome].next}.`);
      expect(closed.error?.message).not.toContain('A correction goes back');
    }
    const recompile = await decide(superseded[0], decision);
    expect(recompile.error?.message).toContain(
      'The call after `recompile-required`: prepare, then settle under the new capsule.',
    );
    expect(SETTLEMENT_OUTCOME_RULES.settled.next).toBe('none');
    expect(await settledRows()).toEqual(rows);
    expect(rows).toHaveLength(closedBatches.length);
    expect(await rowsOf('deviation.decided')).toEqual([]);
    expect(await bundleBlobCount()).toBe(blobs);
  });

  it('Settle_ADecisionThatAnswersLessThanTheBatchWaitsOn_IsRefused', async () => {
    const held = await hold('batch-two-deviations', [
      DEVIATION,
      { deviationKind: 'invalidated-assumption', statement: 'the branch was not main' },
    ]);
    expect(held.pendingDeviations).toHaveLength(2);
    const undecided = held.pendingDeviations?.[1]?.deviationId ?? '<missing>';

    const partial = await decide('batch-two-deviations', decisionsFor(held, 'accepted').slice(0, 1));
    expect(partial.success).toBe(false);
    expect(partial.error?.code).toBe('DECISION_INCOMPLETE');
    expect(partial.error?.message).toContain(undecided);
    expect(await rowsOf('deviation.decided')).toEqual([]);
    expect(await settledRows()).toHaveLength(1);
  });

  it('Settle_ADecisionNamingNoPendingDeviation_IsRefused', async () => {
    await hold('batch-misnamed');
    const result = await decide('batch-misnamed', [
      { deviationId: 'dev:not-this-one', decision: 'accepted', actor: ACTOR, rationale: RATIONALE },
    ]);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('INVALID_INPUT');
    expect(result.error?.message).toContain('dev:not-this-one');
    expect(await rowsOf('deviation.decided')).toEqual([]);
  });

  it('Settle_ADecisionCarryingClaims_IsRefused', async () => {
    const held = await hold('batch-decision-with-claims');
    const result = await settle({
      featureId: STREAM,
      capsuleVersion: 7,
      batchId: 'batch-decision-with-claims',
      claims: [passingClaim()],
      decisions: decisionsFor(held, 'accepted'),
    });
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('INVALID_INPUT');
    expect(result.error?.message).toContain('decisions only');
    expect(await settledRows()).toHaveLength(1);
  });

  it('Settle_AnEmptyDecisionList_IsRefusedRatherThanSettledAsAClaimlessBatch', async () => {
    await hold('batch-empty-decisions');
    const onHeld = await decide('batch-empty-decisions', []);
    expect(onHeld.success).toBe(false);
    expect(onHeld.error?.code).toBe('INVALID_INPUT');
    expect(onHeld.error?.message).toContain('at least one pending deviation');

    const onNew = await decide('batch-never-submitted', []);
    expect(onNew.success).toBe(false);
    expect(onNew.error?.code).toBe('INVALID_INPUT');
    expect(await settledRows()).toHaveLength(1);
    expect(await rowsOf('deviation.decided')).toEqual([]);
  });

  it('Settle_AMalformedDecision_IsRefusedWithoutAdjudicating', async () => {
    await hold('batch-malformed-decision');
    const malformed: unknown[] = [
      'yes',
      [{ deviationId: 'dev:x' }],
      [{ deviationId: 'dev:x', decision: 'maybe', actor: ACTOR, rationale: RATIONALE }],
      [
        { deviationId: 'dev:x', decision: 'accepted', actor: ACTOR, rationale: RATIONALE },
        { deviationId: 'dev:x', decision: 'rejected', actor: ACTOR, rationale: RATIONALE },
      ],
    ];
    for (const decisions of malformed) {
      const result = await decide('batch-malformed-decision', decisions);
      expect(result.success, JSON.stringify(decisions)).toBe(false);
      expect(result.error?.code).toBe('INVALID_INPUT');
    }
    expect(await settledRows()).toHaveLength(1);
  });

  /**
   * A deviation can name the unfinished tasks that it affects and the change that it proposes.
   * These tests cover the identity of such a deviation and the bounds of the request. They also
   * cover the three findings about an affected task, and where each of the two fields is recorded.
   */
  describe('the tasks a deviation affects and the change it proposes', () => {
    const PINNED_BATCH = 'batch-pinned-identity';
    const PINNED_DEVIATION_ID = 'dev:f4aef546177109c40c61815f';
    const PINNED_REQUEST_DIGEST = 'sha256:589a9740a8316d6667c7265281e95ca4cd771fbff1e6891e329268dcef93f7b2';
    const CHANGE = 'read the store through the adapter';

    async function submit(batchId: string, deviations: readonly unknown[], capsuleVersion = 7): Promise<ToolResult> {
      return settle({ featureId: STREAM, capsuleVersion, batchId, claims: [passingClaim()], deviations });
    }

    function affecting(...affectedTasks: string[]): Record<string, unknown> {
      return { ...DEVIATION, affectedTasks };
    }

    function findingsOf(receipt: SettlementReceipt): string[][] {
      return receipt.findings.map((finding) => [finding.kind, finding.subject, finding.at]);
    }

    async function proposals(): Promise<ReturnType<typeof DeviationProposedData.parse>[]> {
      return (await rowsOf('deviation.proposed')).map((row) => DeviationProposedData.parse(row.data));
    }

    /**
     * The literals use the earlier wire shape with this fixture's corrected workflow identity.
     * Independent canonical JSON hashing fixes the deviation ID and request digest.
     */
    it('Settle_ADeviationCarryingNoNewField_KeepsItsIdAndItsRequestDigest', async () => {
      const held = await hold(PINNED_BATCH);
      expect(held.pendingDeviations).toStrictEqual([{ deviationId: PINNED_DEVIATION_ID, ...DEVIATION }]);
      const historicalClaim = {
        taskId: 'task-verify',
        fields: { passed: true, worktreePath: '/nonexistent-settle-worktree' },
        evidence: [],
      };
      expect(canonicalRequestDigest({
        streamId: STREAM,
        identity: { ...held.capsule, definitionVersion: corpusCapsule().identity.definitionVersion },
        claims: [historicalClaim],
        deviations: [DEVIATION],
      })).toBe(PINNED_REQUEST_DIGEST);
      expect((await bundleOf(held)).deviations).toStrictEqual([DEVIATION]);
      expect(await proposals()).toStrictEqual([
        {
          operationId: held.operationId,
          workflowId: held.capsule.workflowId,
          capsuleVersion: 7,
          batchId: PINNED_BATCH,
          deviationId: PINNED_DEVIATION_ID,
          ...DEVIATION,
        },
      ]);
    });

    /**
     * The historical bundle remains readable. A held row alone supplies no authenticated origin
     * for a new decision.
     */
    it('Settle_AHistoricalHeldRowWithoutAnOperationClaim_CannotBeDecided', async () => {
      const compiled = baseValidCapsule().identity;
      const capsule = {
        workflowId: compiled.workflowId,
        definitionVersion: compiled.definitionVersion,
        designVersion: compiled.designVersion,
        capsuleVersion: 7,
        batchId: PINNED_BATCH,
      };
      const heldOperation = 'settle:held-by-the-earlier-build';
      const adjudicated = { claims: 1, requiredResults: 1, fields: 2, evidence: 0, deviations: 1, verification: 0, decisions: 0 };
      const earlierBundle = {
        bundleVersion: '1.0',
        kind: 'settlement-adjudication',
        operationId: heldOperation,
        streamId: STREAM,
        requestDigest: PINNED_REQUEST_DIGEST,
        capsule,
        outcome: 'deviation-pending',
        acceptedTasks: ['task-verify'],
        findings: [
          {
            kind: 'deviation-awaiting-approval',
            subject: 'invalidated-assumption',
            at: 'deviations[0].deviationKind',
            message: 'held for approval',
          },
        ],
        claims: [{ taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] }],
        deviations: [{ deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' }],
        decisions: [],
        adjudicated,
        verification: [],
        settledAt: '2026-01-01T00:00:00.000Z',
      };
      const digest = await store.bundleStore.put(Buffer.from(`${JSON.stringify(earlierBundle)}\n`, 'utf8'));
      await store.append(STREAM, {
        type: 'execution.settled',
        data: ExecutionSettledData.parse({
          operationId: heldOperation,
          workflowId: capsule.workflowId,
          capsuleVersion: 7,
          batchId: PINNED_BATCH,
          definitionVersion: capsule.definitionVersion,
          outcome: 'deviation-pending',
          acceptedTasks: ['task-verify'],
          findingCounts: [{ kind: 'deviation-awaiting-approval', count: 1 }],
          adjudicated,
          requestDigest: PINNED_REQUEST_DIGEST,
          [BUNDLE_REF_FIELD]: [{ artifactId: `run-bundle:settlement-adjudication:${PINNED_BATCH}:7`, digest }],
        }),
      });

      const tail = (await store.query(STREAM)).length;
      const blobs = await bundleBlobCount();
      const stored = decodeSettlementBundle(await store.bundleStore.resolve(digest));
      expect(stored.deviations).toEqual([DEVIATION]);
      expect(stored.requestDigest).toBe(PINNED_REQUEST_DIGEST);
      const result = await decide(PINNED_BATCH, [
        { deviationId: PINNED_DEVIATION_ID, decision: 'accepted', actor: ACTOR, rationale: RATIONALE },
      ]);
      expect(result.error).toMatchObject({
        code: 'CAPSULE_UNRESOLVED',
        message: expect.stringContaining('original operation claim is missing'),
      });
      expect(await completionRows()).toEqual([]);
      expect(await rowsOf('deviation.decided')).toEqual([]);
      expect(await store.query(STREAM)).toHaveLength(tail);
      expect(await bundleBlobCount()).toBe(blobs);
    });

    /**
     * Historical receipt decoding preserves lists larger than the bounds on fresh submissions.
     * A bare historical row cannot authorize a new decision.
     */
    it('Settle_HistoricalHeldBundlesOverInputBounds_RemainReadableWithoutNewDecisions', async () => {
      const compiled = baseValidCapsule().identity;
      const heldByHand = async (
        batchId: string,
        deviations: readonly { deviationKind: string; statement: string; affectedTasks?: string[] }[],
      ) => {
        const capsule = {
          workflowId: compiled.workflowId,
          definitionVersion: compiled.definitionVersion,
          designVersion: compiled.designVersion,
          capsuleVersion: 7,
          batchId,
        };
        const operationId = `settle:held-by-hand-${batchId}`;
        const requestDigest = `sha256:held-by-hand-${batchId}`;
        const adjudicated = {
          claims: 1,
          requiredResults: 1,
          fields: 2,
          evidence: 0,
          deviations: deviations.length,
          verification: 0,
          decisions: 0,
        };
        const bundle = {
          bundleVersion: '1.0',
          kind: 'settlement-adjudication',
          operationId,
          streamId: STREAM,
          requestDigest,
          capsule,
          outcome: 'deviation-pending',
          acceptedTasks: ['task-verify'],
          findings: deviations.map((deviation, index) => ({
            kind: 'deviation-awaiting-approval',
            subject: deviation.deviationKind,
            at: `deviations[${index}].deviationKind`,
            message: 'held for approval',
          })),
          claims: [{ taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] }],
          deviations,
          decisions: [],
          adjudicated,
          verification: [],
          settledAt: '2026-01-01T00:00:00.000Z',
        };
        const digest = await store.bundleStore.put(Buffer.from(`${JSON.stringify(bundle)}\n`, 'utf8'));
        await store.append(STREAM, {
          type: 'execution.settled',
          data: ExecutionSettledData.parse({
            operationId,
            workflowId: capsule.workflowId,
            capsuleVersion: 7,
            batchId,
            definitionVersion: capsule.definitionVersion,
            outcome: 'deviation-pending',
            acceptedTasks: ['task-verify'],
            findingCounts: [{ kind: 'deviation-awaiting-approval', count: deviations.length }],
            adjudicated,
            requestDigest,
            [BUNDLE_REF_FIELD]: [{ artifactId: `run-bundle:settlement-adjudication:${batchId}:7`, digest }],
          }),
        });
        return { ids: deviations.map((deviation) => deviationIdOf(capsule, deviation)), digest };
      };
      const accepting = (deviationIds: readonly string[]): Record<string, unknown>[] =>
        deviationIds.map((deviationId) => ({ deviationId, decision: 'accepted', actor: ACTOR, rationale: RATIONALE }));

      const seventeen = Array.from({ length: MAX_DEVIATIONS_PER_BATCH + 1 }, (_, n) => ({
        deviationKind: 'invalidated-assumption',
        statement: `assumption ${n} did not hold`,
      }));
      const many = await heldByHand('batch-held-with-seventeen', seventeen);
      expect(new Set(many.ids).size).toBe(17);
      expect(decodeSettlementBundle(await store.bundleStore.resolve(many.digest)).deviations).toEqual(seventeen);
      const thirtyThree = Array.from(
        { length: MAX_AFFECTED_TASKS_PER_DEVIATION + 1 },
        (_, n) => `task-bound-${String(n).padStart(2, '0')}`,
      );
      const wide = await heldByHand('batch-held-with-thirty-three', [{ ...DEVIATION, affectedTasks: thirtyThree }]);
      expect(decodeSettlementBundle(await store.bundleStore.resolve(wide.digest)).deviations[0]?.affectedTasks).toEqual(thirtyThree);
      const tail = (await store.query(STREAM)).length;
      const blobs = await bundleBlobCount();
      for (const [batchId, ids] of [
        ['batch-held-with-seventeen', many.ids],
        ['batch-held-with-thirty-three', wide.ids],
      ] as const) {
        const result = await decide(batchId, accepting(ids));
        expect(result.error).toMatchObject({
          code: 'CAPSULE_UNRESOLVED',
          message: expect.stringContaining('original operation claim is missing'),
        });
      }
      expect(await completionRows()).toEqual([]);
      expect(await rowsOf('deviation.decided')).toEqual([]);
      expect(await store.query(STREAM)).toHaveLength(tail);
      expect(await bundleBlobCount()).toBe(blobs);
    });

    /** A retry in another spelling gets the first receipt and appends nothing. An empty list is no list. */
    it('Settle_AffectedTasksReorderedRepeatedOrEmpty_AreTheSameRequest', async () => {
      await seedPlan();
      const first = receiptOf(await submit('batch-spellings', [affecting('task-other', 'task-later')]));
      expect(first.outcome).toBe('deviation-pending');
      expect(first.pendingDeviations?.[0]?.affectedTasks).toEqual(['task-later', 'task-other']);
      const reordered = receiptOf(await submit('batch-spellings', [affecting('task-later', 'task-other')]));
      const repeated = receiptOf(
        await submit('batch-spellings', [affecting('task-later', 'task-other', 'task-later', 'task-other')]),
      );
      expect(reordered).toEqual(first);
      expect(repeated).toEqual(first);

      const bare = receiptOf(await submit('batch-empty-list', [DEVIATION]));
      const empty = receiptOf(await submit('batch-empty-list', [affecting()]));
      expect(empty).toEqual(bare);
      expect(Object.keys(bare.pendingDeviations?.[0] ?? {}).sort()).toEqual(['deviationId', 'deviationKind', 'statement']);

      expect(await settledRows()).toHaveLength(2);
      expect(await proposals()).toHaveLength(2);
      const changed = await submit('batch-spellings', [affecting('task-later')]);
      expect(changed.error?.code).toBe('OPERATION_DIGEST_MISMATCH');
    });

    it('Settle_TwoDeviationsThatDifferOnlyInTheirAffectedTasks_HaveDistinctIds', async () => {
      await seedPlan();
      const held = await hold('batch-two-task-lists', [affecting('task-later'), affecting('task-other'), DEVIATION]);
      const ids = (held.pendingDeviations ?? []).map((pending) => pending.deviationId);
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
      expect((await proposals()).map((row) => row.deviationId)).toEqual(ids);
    });

    it('Settle_TwoDeviationsThatDifferOnlyInTheirProposedChange_HaveDistinctIds', async () => {
      const held = await hold('batch-two-changes', [
        { ...DEVIATION, proposedChange: CHANGE },
        { ...DEVIATION, proposedChange: 'replace the store' },
        DEVIATION,
      ]);
      const ids = (held.pendingDeviations ?? []).map((pending) => pending.deviationId);
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
      expect((await proposals()).map((row) => row.deviationId)).toEqual(ids);
    });

    /** The second spelling of each pair is the same deviation, so one decision answers the pair. */
    it('Settle_TwoIdenticalDeviations_AreOne', async () => {
      await seedPlan();
      const plain = await hold('batch-identical-plain', [DEVIATION, { ...DEVIATION }]);
      expect(plain.pendingDeviations).toHaveLength(1);
      expect(plain.adjudicated.deviations).toBe(1);

      const held = await hold('batch-identical', [
        { ...DEVIATION, affectedTasks: ['task-later', 'task-other'], proposedChange: CHANGE },
        { proposedChange: CHANGE, affectedTasks: ['task-other', 'task-later', 'task-other'], ...DEVIATION },
      ]);
      expect(held.pendingDeviations).toHaveLength(1);
      expect(held.adjudicated.deviations).toBe(1);
      expect((await bundleOf(held)).deviations).toHaveLength(1);
      expect(await proposals()).toHaveLength(2);

      const decided = receiptOf(await decide('batch-identical', decisionsFor(held, 'accepted')));
      expect(decided.outcome).toBe('settled');
      expect(decided.adjudicated.decisions).toBe(1);
    });

    /**
     * A decision names a deviation by id only. The round refuses an id that the held batch does not
     * give. Thus a settled decision proves that the read batch gives the ids of the receipt.
     */
    it('Settle_AHeldBatchReadBackForItsDecision_YieldsTheSameDeviationIds', async () => {
      await seedPlan();
      const held = await hold('batch-read-back', [
        { ...DEVIATION, affectedTasks: ['task-other', 'task-later'], proposedChange: CHANGE },
        { deviationKind: 'invalidated-assumption', statement: 'the branch was not main', affectedTasks: ['task-other'] },
        { deviationKind: 'invalidated-assumption', statement: 'the cache was cold', proposedChange: 'warm the cache' },
        DEVIATION,
      ]);
      const ids = (held.pendingDeviations ?? []).map((pending) => pending.deviationId);
      expect(new Set(ids).size).toBe(4);
      expect((await bundleOf(held)).deviations).toStrictEqual([
        { ...DEVIATION, affectedTasks: ['task-later', 'task-other'], proposedChange: CHANGE },
        { deviationKind: 'invalidated-assumption', statement: 'the branch was not main', affectedTasks: ['task-other'] },
        { deviationKind: 'invalidated-assumption', statement: 'the cache was cold', proposedChange: 'warm the cache' },
        DEVIATION,
      ]);

      const decisions = decisionsFor(held, 'accepted');
      const decided = receiptOf(await decide('batch-read-back', decisions));
      expect(decided.outcome).toBe('settled');
      expect(decided.adjudicated.decisions).toBe(4);
      expect((await rowsOf('deviation.decided')).map((row) => DeviationDecidedData.parse(row.data).deviationId)).toEqual(ids);
      expect((await proposals()).map((row) => row.deviationId)).toEqual(ids);
    });

    /**
     * The hand parser and the registered schema hold the same two bounds. A request at a bound is
     * adjudicated, so the refusal is the bound and not the shape of the request.
     */
    it('Settle_ASeventeenthDeviationOrAThirtyThirdAffectedTask_IsRefusedAsInvalidInput', async () => {
      const deviationsOf = (count: number): Record<string, unknown>[] =>
        Array.from({ length: count }, (_, n) => ({
          deviationKind: 'invalidated-assumption',
          statement: `assumption ${n} did not hold`,
        }));
      const tasksOf = (count: number): string[] => Array.from({ length: count }, (_, n) => `task-bound-${n}`);
      const version = 8;
      await seedPrepared(withVersion(baseValidCapsule(), version), tasksOf(32));
      const before = await bundleBlobCount();

      const seventeen = await submit('batch-seventeen', deviationsOf(17), version);
      expect(seventeen.success).toBe(false);
      expect(seventeen.error?.code).toBe('INVALID_INPUT');
      expect(seventeen.error?.message).toContain('at most 16');
      const thirtyThree = await submit('batch-thirty-three', [affecting(...tasksOf(33))], version);
      expect(thirtyThree.success).toBe(false);
      expect(thirtyThree.error?.code).toBe('INVALID_INPUT');
      expect(thirtyThree.error?.message).toContain('at most 32');
      expect(await settledRows()).toEqual([]);
      expect(await proposals()).toEqual([]);
      expect(await bundleBlobCount()).toBe(before);

      const schema = settleActions.find((action) => action.name === 'settle')?.schema;
      expect(schema).toBeDefined();
      const request = (deviations: unknown): Record<string, unknown> => ({
        featureId: STREAM,
        capsuleVersion: version,
        batchId: 'batch-bounds',
        claims: [passingClaim()],
        deviations,
      });
      expect(schema?.safeParse(request(deviationsOf(16))).success).toBe(true);
      expect(schema?.safeParse(request(deviationsOf(17))).success).toBe(false);
      expect(schema?.safeParse(request([affecting(...tasksOf(32))])).success).toBe(true);
      expect(schema?.safeParse(request([affecting(...tasksOf(33))])).success).toBe(false);

      const sixteen = receiptOf(await submit('batch-sixteen', deviationsOf(16), version));
      expect(sixteen.outcome).toBe('deviation-pending');
      expect(sixteen.pendingDeviations).toHaveLength(16);
      const thirtyTwo = receiptOf(await submit('batch-thirty-two', [affecting(...tasksOf(32))], version));
      expect(thirtyTwo.outcome).toBe('deviation-pending');
      expect(thirtyTwo.pendingDeviations?.[0]?.affectedTasks).toHaveLength(32);
    });

    /**
     * Identical deviations are one deviation, and a repeated task id is one id. The bounds count
     * the entries of the request, before any entry is made one with another.
     * Thus seventeen copies of one deviation are refused, and so are thirty-three ids that name two tasks.
     * The hand parser and the registered schema agree, and the last two requests show the same lists inside the bounds.
     */
    it('Settle_SeventeenIdenticalDeviationsOrThirtyThreeRepeatedTaskIds_AreRefusedAsInvalidInput', async () => {
      await seedPlan();
      const copiesOf = (count: number): Record<string, unknown>[] => Array.from({ length: count }, () => ({ ...DEVIATION }));
      const repeatedIds = (count: number): string[] =>
        Array.from({ length: count }, (_, n) => (n % 2 === 0 ? 'task-later' : 'task-other'));
      expect(new Set(repeatedIds(33)).size).toBe(2);

      const seventeen = await submit('batch-seventeen-identical', copiesOf(17));
      expect(seventeen.success).toBe(false);
      expect(seventeen.error?.code).toBe('INVALID_INPUT');
      expect(seventeen.error?.message).toContain('at most 16');
      const thirtyThree = await submit('batch-thirty-three-repeated', [affecting(...repeatedIds(33))]);
      expect(thirtyThree.success).toBe(false);
      expect(thirtyThree.error?.code).toBe('INVALID_INPUT');
      expect(thirtyThree.error?.message).toContain('at most 32');
      expect(await settledRows()).toEqual([]);
      expect(await proposals()).toEqual([]);
      expect(await bundleBlobCount()).toBe(seededBlobs);

      const schema = settleActions.find((action) => action.name === 'settle')?.schema;
      expect(schema).toBeDefined();
      const request = (deviations: unknown): Record<string, unknown> => ({
        featureId: STREAM,
        capsuleVersion: 7,
        batchId: 'batch-repeated-bounds',
        claims: [passingClaim()],
        deviations,
      });
      expect(schema?.safeParse(request(copiesOf(16))).success).toBe(true);
      expect(schema?.safeParse(request(copiesOf(17))).success).toBe(false);
      expect(schema?.safeParse(request([affecting(...repeatedIds(32))])).success).toBe(true);
      expect(schema?.safeParse(request([affecting(...repeatedIds(33))])).success).toBe(false);

      const sixteen = receiptOf(await submit('batch-sixteen-identical', copiesOf(16)));
      expect(sixteen.outcome).toBe('deviation-pending');
      expect(sixteen.pendingDeviations).toHaveLength(1);
      const thirtyTwo = receiptOf(await submit('batch-thirty-two-repeated', [affecting(...repeatedIds(32))]));
      expect(thirtyTwo.outcome).toBe('deviation-pending');
      expect(thirtyTwo.pendingDeviations?.[0]?.affectedTasks).toEqual(['task-later', 'task-other']);
    });

    /**
     * The proposed change is part of the request. The same batch with the same text is a retry, and
     * it gets the first receipt. The same batch with another text is another request, so it is refused.
     */
    it('Settle_TheSameBatchWithADifferentProposedChange_IsADigestMismatch', async () => {
      const proposing = (proposedChange: string): Record<string, unknown>[] => [{ ...DEVIATION, proposedChange }];
      const first = receiptOf(await submit('batch-proposed-digest', proposing('a')));
      expect(first.outcome).toBe('deviation-pending');
      expect((await bundleOf(first)).deviations).toStrictEqual([{ ...DEVIATION, proposedChange: 'a' }]);
      const blobs = await bundleBlobCount();

      const retried = receiptOf(await submit('batch-proposed-digest', proposing('a')));
      expect(retried).toEqual(first);

      const changed = await submit('batch-proposed-digest', proposing('b'));
      expect(changed.success).toBe(false);
      expect(changed.error?.code).toBe('OPERATION_DIGEST_MISMATCH');
      expect(changed.error?.message).toContain('batch-proposed-digest');
      expect(await settledRows()).toHaveLength(1);
      expect(await proposals()).toHaveLength(1);
      expect(await bundleBlobCount()).toBe(blobs);
    });

    /**
     * The first deviation names no task and the second names a task that the plan does not hold.
     * The plan is read when one deviation of the batch names a task, and not only when each one does.
     */
    it('Settle_ABatchWithOneDeviationThatNamesAnUnknownTaskAndOneThatNamesNone_IsRejected', async () => {
      await seedPlan();
      const receipt = receiptOf(
        await submit('batch-one-names-one-does-not', [
          { deviationKind: 'invalidated-assumption', statement: 'the branch was not main' },
          affecting('task-ghost'),
        ]),
      );
      expect(receipt.outcome).toBe('rejected');
      expect(findingsOf(receipt)).toEqual([
        ['deviation-awaiting-approval', 'invalidated-assumption', 'deviations[0].deviationKind'],
        ['deviation-unknown-task', 'task-ghost', 'deviations[1].affectedTasks[0]'],
      ]);
      expect(receipt.pendingDeviations).toBeUndefined();
      expect(await proposals()).toEqual([]);
    });

    it('Settle_AMalformedAffectedTaskListOrProposedChange_IsRefusedWithoutAdjudicating', async () => {
      await seedPlan();
      const malformed: unknown[] = [
        { ...DEVIATION, affectedTasks: 'task-later' },
        { ...DEVIATION, affectedTasks: ['task-later', 7] },
        { ...DEVIATION, affectedTasks: [''] },
        { ...DEVIATION, proposedChange: '' },
        { ...DEVIATION, proposedChange: ['replace the store'] },
      ];
      for (const deviation of malformed) {
        const result = await submit('batch-malformed-deviation', [deviation]);
        expect(result.success, JSON.stringify(deviation)).toBe(false);
        expect(result.error?.code, JSON.stringify(deviation)).toBe('INVALID_INPUT');
        expect(result.error?.message).toContain('deviations[0].');
      }
      expect(await settledRows()).toEqual([]);
    });

    /** The second affected task is pending in the plan, so the one finding is the whole verdict. */
    it('Settle_AnAffectedTaskThePlanDoesNotHold_RejectsTheBatchRatherThanHoldingIt', async () => {
      await seedPlan();
      const receipt = receiptOf(await submit('batch-unknown-task', [affecting('task-later', 'task-ghost')]));
      expect(receipt.outcome).toBe('rejected');
      expect(findingsOf(receipt)).toEqual([['deviation-unknown-task', 'task-ghost', 'deviations[0].affectedTasks[0]']]);
      expect(receipt.findings[0]?.message).toContain('holds no such task');
      expect(receipt.pendingDeviations).toBeUndefined();
      expect(receipt.verification).toEqual([]);
      const [row] = await settledRows();
      expect(ExecutionSettledData.parse(row?.data).outcome).toBe('rejected');
      expect(ExecutionSettledData.parse(row?.data).findingCounts).toEqual([{ kind: 'deviation-unknown-task', count: 1 }]);
      expect(await completionRows()).toEqual([]);
    });

    /**
     * A malformed projected task list cannot add unapproved tasks or hide an approved task.
     */
    it('Settle_APlanEntryTheReaderRefuses_DoesNotMakeAnotherTaskUnknown', async () => {
      await seedPlan([
        { id: 'task-stamped-wrong', title: 'a stamp outside the vocabulary', status: 'pending', riskTier: 'extreme' },
        { title: 'an entry with no id', status: 'pending' },
        { id: 'task-later', title: 'later work', status: 'pending' },
      ]);
      const held = await hold('batch-beside-a-refused-entry', [affecting('task-later')]);
      expect(held.findings.map((finding) => finding.kind)).toEqual(['deviation-awaiting-approval']);
      expect(held.pendingDeviations?.[0]?.affectedTasks).toEqual(['task-later']);

      const rejected = receiptOf(await submit('batch-names-a-refused-entry', [affecting('task-stamped-wrong')]));
      expect(rejected.outcome).toBe('rejected');
      expect(findingsOf(rejected)).toEqual([
        ['deviation-unknown-task', 'task-stamped-wrong', 'deviations[0].affectedTasks[0]'],
      ]);
      expect(rejected.findings[0]?.message).toContain('holds no such task');
    });

    /**
     * The keyed patch breaks the mutable workflow projection. Settlement can still read the
     * affected task from the approved plan.
     */
    it('Settle_AnUnreadableStateProjection_DoesNotReplaceApprovedTaskMembership', async () => {
      await seedPlan();
      await store.append(STREAM, {
        type: 'state.patched',
        data: { patch: { 'tasks[id=task-later].status': 'complete' } },
      });
      const resolved = await resolveWorkflowState({ featureId: STREAM, eventStore: store });
      expect('error' in resolved).toBe(true);
      const held = await hold('batch-unresolved-state', [affecting('task-later')]);
      expect(held.pendingDeviations?.map((deviation) => deviation.affectedTasks)).toEqual([['task-later']]);
    });

    /** Affected tasks with accepted verifier standing require a separate rework task. */
    it('Settle_AnAffectedTaskThatIsFinished_RejectsTheBatchAndSaysToPlanTheReworkAsANewTask', async () => {
      await verifyPendingPlanTask('task-done');
      await verifyPendingPlanTask('task-shipped');
      await seedPlan();
      const receipt = receiptOf(await submit('batch-finished-task', [affecting('task-done', 'task-later', 'task-shipped')]));
      expect(receipt.outcome).toBe('rejected');
      expect(findingsOf(receipt)).toEqual([
        ['deviation-names-finished-task', 'task-done', 'deviations[0].affectedTasks[0]'],
        ['deviation-names-finished-task', 'task-shipped', 'deviations[0].affectedTasks[2]'],
      ]);
      for (const finding of receipt.findings) {
        expect(finding.message).toContain('plan the rework as a new task');
      }
      expect(receipt.pendingDeviations).toBeUndefined();
    });

    /**
     * The plan patch comes after the completion row and says that the task is pending. The resolved
     * state agrees with the patch, so only the row on the stream shows that the task is finished.
     */
    it('Settle_AnAffectedTaskWithACompletionRowAndAPendingPlanStatus_IsFinished', async () => {
      await verifyPendingPlanTask('task-later');
      await seedPlan();
      expect(await resolvedTasks()).toContainEqual({ id: 'task-later', title: 'later work', status: 'pending' });

      const receipt = receiptOf(await submit('batch-completion-row', [affecting('task-later')]));
      expect(receipt.outcome).toBe('rejected');
      expect(findingsOf(receipt)).toEqual([
        ['deviation-names-finished-task', 'task-later', 'deviations[0].affectedTasks[0]'],
      ]);
      expect(receipt.findings[0]?.message).toContain('plan the rework as a new task');
    });

    it('Settle_AnAffectedTaskTheBatchClaims_RejectsTheBatch', async () => {
      await seedPlan();
      const receipt = receiptOf(await submit('batch-claimed-task', [affecting('task-verify', 'task-later')]));
      expect(receipt.outcome).toBe('rejected');
      expect(findingsOf(receipt)).toEqual([
        ['deviation-names-claimed-task', 'task-verify', 'deviations[0].affectedTasks[1]'],
      ]);
      expect(receipt.findings[0]?.message).toContain('this batch claims that task');
      expect(receipt.pendingDeviations).toBeUndefined();
      expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
      expect(await completionRows()).toEqual([]);
    });

    /**
     * Each rejected batch leaves its record and no proposal. A decision finds nothing held. The
     * held batch at the end leaves the one proposal row, so the count is not zero by default.
     */
    it('Settle_ABatchRejectedForAnAffectedTask_LeavesNoProposalRow', async () => {
      await verifyPendingPlanTask('task-done');
      await seedPlan();
      const rejections: readonly (readonly [string, string, string])[] = [
        ['batch-rejected-unknown', 'task-ghost', 'deviation-unknown-task'],
        ['batch-rejected-finished', 'task-done', 'deviation-names-finished-task'],
        ['batch-rejected-claimed', 'task-verify', 'deviation-names-claimed-task'],
      ];
      for (const [batchId, taskId, kind] of rejections) {
        const receipt = receiptOf(await submit(batchId, [{ ...affecting(taskId), proposedChange: CHANGE }]));
        expect(receipt.outcome, batchId).toBe('rejected');
        expect(receipt.findings.map((finding) => finding.kind), batchId).toEqual([kind]);
        expect(receipt.pendingDeviations, batchId).toBeUndefined();
        const decision = await decide(batchId, [
          { deviationId: 'dev:000000000000000000000000', decision: 'accepted', actor: ACTOR, rationale: RATIONALE },
        ]);
        expect(decision.error?.code, batchId).toBe('BATCH_NOT_HELD');
      }
      expect(await proposals()).toEqual([]);
      expect((await settledRows()).map((row) => row.data.outcome)).toEqual(['settled', 'rejected', 'rejected', 'rejected']);
      expect(await rowsOf('deviation.decided')).toEqual([]);

      await hold('batch-held-after-the-rejections', [affecting('task-later')]);
      expect(await proposals()).toHaveLength(1);
    });

    /** The capsule was compiled before the plan held the task, so its graph does not name the task. */
    it('Settle_AnUnapprovedProjectedTask_CannotBeNamed', async () => {
      await seedPlan([...PLAN, { id: 'task-added-later', title: 'planned after the compilation', status: 'pending' }]);
      expect(baseValidCapsule().graph.tasks.map((task) => task.taskId)).not.toContain('task-added-later');

      const receipt = receiptOf(await submit('batch-names-a-new-task', [affecting('task-added-later')]));
      expect(receipt.outcome).toBe('rejected');
      expect(receipt.findings.map((finding) => finding.kind)).toEqual(['deviation-unknown-task']);
      expect(receipt.pendingDeviations).toBeUndefined();
    });

    /**
     * Removing an affected task from the mutable projection changes neither a new hold nor the
     * decision on an existing hold. Both still bind the approved plan.
     */
    it('Settle_ADecisionAfterAProjectionDropsTheApprovedTask_StillSettles', async () => {
      await seedPlan();
      const held = await hold('batch-replanned', [affecting('task-later')]);
      await seedPlan(PLAN.filter((task) => task.id !== 'task-later'));

      const fresh = await hold('batch-after-the-replan', [affecting('task-later')]);
      expect(fresh.pendingDeviations?.map((deviation) => deviation.affectedTasks)).toEqual([['task-later']]);

      const decided = receiptOf(await decide('batch-replanned', decisionsFor(held, 'accepted')));
      expect(decided.outcome).toBe('settled');
      expect(decided.findings).toEqual([]);
      expect(decided.acceptedTasks).toEqual(['task-verify']);
      expect(await completionRows()).toHaveLength(1);
    });

    /**
     * The change is in the bundle of the held batch and nowhere else. No row of the stream and no
     * receipt of either round holds its text.
     */
    it('Settle_AHeldBatchWithAProposedChange_KeepsTheChangeOutOfTheRowAndTheReceipt', async () => {
      await seedPlan();
      const held = await hold('batch-proposed-change', [{ ...affecting('task-later'), proposedChange: CHANGE }]);
      expect((await bundleOf(held)).deviations).toStrictEqual([
        { ...DEVIATION, affectedTasks: ['task-later'], proposedChange: CHANGE },
      ]);
      expect(JSON.stringify(held)).not.toContain(CHANGE);
      const [proposal] = await proposals();
      expect(proposal).toBeDefined();
      expect(Object.keys(proposal ?? {})).not.toContain('proposedChange');

      const decided = receiptOf(await decide('batch-proposed-change', decisionsFor(held, 'accepted')));
      expect(decided.outcome).toBe('settled');
      expect(JSON.stringify(decided)).not.toContain(CHANGE);
      expect(JSON.stringify(await store.query(STREAM))).not.toContain(CHANGE);
      expect((await bundleOf(decided)).deviations).toStrictEqual([
        { ...DEVIATION, affectedTasks: ['task-later'], proposedChange: CHANGE },
      ]);
    });

    /** The row and the receipt name the tasks in the normal form: sorted, and each id once. */
    it('Settle_AHeldBatchWithAffectedTasks_NamesThemOnTheProposalRow', async () => {
      await seedPlan();
      const held = await hold('batch-affected-tasks', [affecting('task-other', 'task-later', 'task-other')]);
      const [proposal] = await proposals();
      expect(proposal).toStrictEqual({
        operationId: held.operationId,
        workflowId: held.capsule.workflowId,
        capsuleVersion: 7,
        batchId: 'batch-affected-tasks',
        deviationId: held.pendingDeviations?.[0]?.deviationId,
        ...DEVIATION,
        affectedTasks: ['task-later', 'task-other'],
      });
      expect(held.pendingDeviations).toStrictEqual([
        { deviationId: proposal?.deviationId, ...DEVIATION, affectedTasks: ['task-later', 'task-other'] },
      ]);
    });
  });
});

/**
 * A worker can report its task as blocked and name that task in a deviation of the same batch.
 * The batch returns no result for the task, so the deviation affects work that is still to do.
 *
 * The capsule of these tests requires `task-verify` and a second task, and it lists one kind as material.
 * Each held batch claims `task-verify` as completed and reports the second task as blocked.
 * Its one deviation names the second task. The gate of the second task is seeded.
 * Thus a segment for that task commits if one runs, and the tests show that none runs.
 */
describe('settle — a deviation that names a task of its own batch', () => {
  const OWN_TASK_VERSION = 70;
  const NAMED_TASK = 'task-named';
  const REASON = 'the migration cannot run on the store that the capsule assumes';
  const MATERIAL = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };
  const CONTEXT = { deviationKind: 'missing-context', statement: 'the capsule did not name the port' };
  const ACTOR = 'human:reviewer';
  const RATIONALE = 'the assumption was wrong and the change is sound';

  type Answer = 'accepted' | 'rejected';

  beforeEach(async () => {
    const capsule = withMaterialEnvelope(capsuleWithTask(NAMED_TASK, OWN_TASK_VERSION));
    await seedPrepared({
      ...capsule,
      settlementContract: { ...capsule.settlementContract, requiredResults: [NAMED_TASK, 'task-verify'] },
    });
    await seedPlan([...PLAN, { id: NAMED_TASK, title: 'the named work', status: 'pending' }]);
    await seedPassingStaticAnalysis(NAMED_TASK);
  });

  function blocked(): Record<string, unknown> {
    return { taskId: NAMED_TASK, status: 'blocked', reason: REASON };
  }

  function namedClaim(): Record<string, unknown> {
    return { taskId: NAMED_TASK, fields: { passed: true, worktreePath: worktreeOf(NAMED_TASK) }, evidence: [] };
  }

  function batch(batchId: string, claims: readonly unknown[]): Record<string, unknown> {
    return { featureId: STREAM, capsuleVersion: OWN_TASK_VERSION, batchId, claims };
  }

  function heldArgs(batchId: string, deviation: Record<string, unknown>): Record<string, unknown> {
    return {
      ...batch(batchId, [passingClaim(), blocked()]),
      deviations: [{ ...deviation, affectedTasks: [NAMED_TASK] }],
    };
  }

  function decisionArgs(batchId: string, held: SettlementReceipt, decision: Answer): Record<string, unknown> {
    return {
      featureId: STREAM,
      capsuleVersion: OWN_TASK_VERSION,
      batchId,
      decisions: (held.pendingDeviations ?? []).map((pending) => ({
        deviationId: pending.deviationId,
        decision,
        actor: ACTOR,
        rationale: RATIONALE,
      })),
    };
  }

  async function hold(batchId: string, deviation: Record<string, unknown>): Promise<SettlementReceipt> {
    const held = receiptOf(await settle(heldArgs(batchId, deviation)));
    expect(held.outcome).toBe('deviation-pending');
    return held;
  }

  function findingsOf(receipt: SettlementReceipt): string[][] {
    return receipt.findings.map((finding) => [finding.kind, finding.subject, finding.at]);
  }

  function tracesOf(receipt: SettlementReceipt): string[][] {
    return (receipt.verification ?? []).map((trace) => [trace.taskId, trace.outcome]);
  }

  async function completedTasks(): Promise<unknown[]> {
    return (await completionRows()).map((row) => row.data.taskId);
  }

  /**
   * The first round. The deviation gets no finding about the task that it names, so it waits for its decision.
   * The hold decides the outcome: nothing is verified, and the receipt names no unresolved task.
   * The proposal row and the receipt name the task, and the bundle holds the blocked claim.
   */
  it('Settle_ABlockedClaimNamedByItsOwnDeviation_HoldsTheBatchAndVerifiesNothing', async () => {
    const held = await hold('batch-own-task-held', MATERIAL);
    expect(findingsOf(held)).toEqual([
      ['task-blocked', NAMED_TASK, 'claims[1]'],
      ['deviation-awaiting-approval', 'invalidated-assumption', 'deviations[0].deviationKind'],
    ]);
    expect(held.round).toBe(0);
    expect(held.acceptedTasks).toEqual(['task-verify']);
    expect(held).not.toHaveProperty('unresolved');
    expect(held).not.toHaveProperty('designRevision');
    expect(held.verification).toEqual([]);
    expect(held.pendingDeviations).toHaveLength(1);
    expect(held.pendingDeviations?.[0]).toMatchObject({ ...MATERIAL, affectedTasks: [NAMED_TASK] });

    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await completedTasks()).toEqual([]);
    expect(await rowsOf('design.revised')).toEqual([]);
    const proposals = (await rowsOf('deviation.proposed')).map((row) => DeviationProposedData.parse(row.data));
    expect(proposals.map((row) => [row.deviationId, row.affectedTasks])).toEqual([
      [held.pendingDeviations?.[0]?.deviationId, [NAMED_TASK]],
    ]);
    expect((await bundleOf(held)).claims).toStrictEqual([
      { taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] },
      { taskId: NAMED_TASK, status: 'blocked', reason: REASON, fields: {}, evidence: [] },
    ]);
  });

  /**
   * The denominator of the hold. The same deviation beside a completed claim for the named task refuses the batch.
   * A blocked claim for a task that the stream shows complete gets the recorded completion, and its deviation
   * names a finished task. Neither batch is held, and neither leaves a proposal row.
   */
  it('Settle_ADeviationThatNamesItsOwnTask_IsRefusedWhenTheClaimIsCompletedOrTheTaskIsFinished', async () => {
    const claimed = receiptOf(
      await settle({
        ...batch('batch-own-task-completed', [passingClaim(), namedClaim()]),
        deviations: [{ ...MATERIAL, affectedTasks: [NAMED_TASK] }],
      }),
    );
    expect(claimed.outcome).toBe('rejected');
    expect(findingsOf(claimed)).toEqual([
      ['deviation-names-claimed-task', NAMED_TASK, 'deviations[0].affectedTasks[0]'],
    ]);
    expect(claimed.findings[0]?.message).toContain('this batch claims that task as completed');
    expect(claimed.pendingDeviations).toBeUndefined();

    expect(receiptOf(await settle(batch('batch-verified-own-task', [namedClaim()]))).outcome).toBe('settled');
    const finished = receiptOf(await settle(heldArgs('batch-own-task-finished', MATERIAL)));
    expect(finished.outcome).toBe('rejected');
    expect(findingsOf(finished)).toEqual([
      ['task-blocked', NAMED_TASK, 'claims[1]'],
      ['deviation-names-finished-task', NAMED_TASK, 'deviations[0].affectedTasks[0]'],
    ]);
    expect(finished.pendingDeviations).toBeUndefined();

    expect(await rowsOf('deviation.proposed')).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
  });

  /**
   * The decision accepts a material deviation. The round records one revision that names the blocked task.
   * It verifies the completed claim and records that task complete. The blocked task stays unresolved,
   * so the batch needs a correction, and the receipt carries the revision. No segment runs for the blocked task.
   */
  it('Settle_AnAcceptedMaterialDeviationThatNamesItsOwnBlockedTask_RevisesTheDesignAndNeedsACorrection', async () => {
    const held = await hold('batch-own-task-material', MATERIAL);
    const deviationId = held.pendingDeviations?.[0]?.deviationId;

    const decided = receiptOf(await settle(decisionArgs('batch-own-task-material', held, 'accepted')));
    expect(decided.outcome).toBe('corrective-capsule');
    expect(decided.round).toBe(1);
    expect(findingsOf(decided)).toEqual([['task-blocked', NAMED_TASK, 'claims[1]']]);
    expect(decided.acceptedTasks).toEqual(['task-verify']);
    expect(decided.unresolved).toStrictEqual([{ taskId: NAMED_TASK, cause: 'task-blocked' }]);
    expect(decided.adjudicated).toMatchObject({ claims: 2, requiredResults: 2, verification: 1, decisions: 1 });
    expect(tracesOf(decided)).toEqual([['task-verify', 'verified']]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
    expect(await completedTasks()).toEqual(['task-verify']);

    expect(decided.designRevision).toStrictEqual({
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: [deviationId],
    });
    const rows = await revisions();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data).toMatchObject({
      operationId: decided.operationId,
      batchId: 'batch-own-task-material',
      capsuleVersion: OWN_TASK_VERSION,
      priorDesignVersion: 1,
      nextDesignVersion: 2,
      deviationIds: [deviationId],
      affectedTasks: [NAMED_TASK],
    });

    const records = await rowsOf('execution.settled');
    expect(
      records.map((row) => ExecutionSettledData.parse(row.data)).map((record) => [
        record.outcome,
        record.round,
        record.unresolvedTasks,
      ]),
    ).toEqual([
      ['deviation-pending', undefined, undefined],
      ['corrective-capsule', 1, [{ taskId: NAMED_TASK, cause: 'task-blocked' }]],
    ]);
    expect(records[1]?.sequence).toBe((rows[0]?.sequence ?? Number.NaN) + 1);
    expect(decided.tailSequence).toBe(records[1]?.sequence);
  });

  /**
   * The revision names the blocked task after the capsule of the batch, so that capsule holds the earlier terms.
   * A later claim for that task needs a recompile. An independent claim can reuse its own proof
   * while the revised task remains open and the phase stays put.
   */
  it('Settle_AClaimAfterItsOwnTaskRevision_RequiresRecompile', async () => {
    const held = await hold('batch-own-task-revising', MATERIAL);
    const decided = receiptOf(await settle(decisionArgs('batch-own-task-revising', held, 'accepted')));
    expect(decided.designRevision).toMatchObject({ nextDesignVersion: 2 });
    const segments = (await rowsOf(INTENT_EXECUTED_EVENT)).length;
    expect(segments).toBe(1);

    const later: readonly (readonly [string, readonly unknown[], string])[] = [
      ['batch-later-claims-the-task', [namedClaim()], 'claims[0].taskId'],
      ['batch-later-reports-the-task', [blocked()], 'claims[0].taskId'],
    ];
    for (const [batchId, claims, at] of later) {
      const receipt = receiptOf(await settle(batch(batchId, claims)));
      expect(receipt.outcome, batchId).toBe('recompile-required');
      expect(findingsOf(receipt), batchId).toEqual([['claim-superseded-by-revision', NAMED_TASK, at]]);
      expect(receipt.findings[0]?.message, batchId).toContain('design version 2');
      expect(receipt.findings[0]?.message, batchId).toContain('prepare again');
      expect(receipt.verification, batchId).toEqual([]);
      expect(receipt, batchId).not.toHaveProperty('unresolved');
      expect(receipt, batchId).not.toHaveProperty('designRevision');
    }
    const omitted = receiptOf(await settle(batch('batch-later-omits-the-task', [passingClaim()])));
    expect(omitted.outcome).toBe('settled');
    expect(omitted.acceptedTasks).toEqual(['task-verify']);
    expect(omitted.phaseMove).toMatchObject({ kind: 'not-decided' });
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(segments);
    expect(await completedTasks()).toEqual(['task-verify']);
    expect(await revisions()).toHaveLength(1);
  });

  /**
   * The kind of the deviation is not material, so the accepted decision revises nothing.
   * The blocked task is unresolved, and the receipt carries no revision. No revision names the task,
   * so a correction on the same capsule claims the task as completed and settles.
   */
  it('Settle_AnAcceptedDeviationThatIsNotMaterialAndNamesItsOwnBlockedTask_IsCorrectedUnderTheSameCapsule', async () => {
    const held = await hold('batch-own-task-context', CONTEXT);
    const decided = receiptOf(await settle(decisionArgs('batch-own-task-context', held, 'accepted')));
    expect(decided.outcome).toBe('corrective-capsule');
    expect(findingsOf(decided)).toEqual([['task-blocked', NAMED_TASK, 'claims[1]']]);
    expect(decided.acceptedTasks).toEqual(['task-verify']);
    expect(decided.unresolved).toStrictEqual([{ taskId: NAMED_TASK, cause: 'task-blocked' }]);
    expect(decided.adjudicated.decisions).toBe(1);
    expect(decided).not.toHaveProperty('designRevision');
    expect(await rowsOf('deviation.decided')).toHaveLength(1);
    expect(await rowsOf('design.revised')).toEqual([]);
    expect(await completedTasks()).toEqual(['task-verify']);

    const corrected = receiptOf(await settle(batch('batch-own-task-context-correction', [namedClaim()])));
    expect(corrected.outcome).toBe('settled');
    expect(corrected.findings).toEqual([]);
    expect(corrected.capsule.capsuleVersion).toBe(OWN_TASK_VERSION);
    expect(corrected).not.toHaveProperty('unresolved');
    expect(tracesOf(corrected)).toEqual([
      ['task-verify', 'already-complete'],
      [NAMED_TASK, 'verified'],
    ]);
    expect(await completedTasks()).toEqual(['task-verify', NAMED_TASK]);
    expect(await rowsOf('design.revised')).toEqual([]);
  });

  /**
   * The decision refuses the deviation, so the batch is rejected. Nothing is verified: the completed claim
   * has no segment and no completion, and the receipt names no unresolved task. The kind is material,
   * and a refused deviation revises nothing.
   */
  it('Settle_ARejectedDeviationThatNamesItsOwnBlockedTask_RejectsTheBatchAndVerifiesNothing', async () => {
    const held = await hold('batch-own-task-refused', MATERIAL);
    const decided = receiptOf(await settle(decisionArgs('batch-own-task-refused', held, 'rejected')));
    expect(decided.outcome).toBe('rejected');
    expect(decided.round).toBe(1);
    expect(decided.findings.map((finding) => finding.kind)).toEqual(['task-blocked', 'deviation-rejected']);
    expect(decided).not.toHaveProperty('unresolved');
    expect(decided).not.toHaveProperty('designRevision');
    expect(decided.verification).toEqual([]);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toEqual([]);
    expect(await completedTasks()).toEqual([]);
    expect(await rowsOf('design.revised')).toEqual([]);
    expect((await rowsOf('deviation.decided')).map((row) => DeviationDecidedData.parse(row.data).decision)).toEqual([
      'rejected',
    ]);
    expect((await settledRows()).map((row) => [row.data.outcome, row.data.round])).toEqual([
      ['deviation-pending', undefined],
      ['rejected', 1],
    ]);
  });

  /**
   * Each round has its own claim. A retry of the held call returns the held receipt, before the decision
   * and after it. A retry of the decision returns the decided receipt with the same revision.
   * No retry appends a row, runs a segment or puts a blob in custody.
   */
  it('Settle_ARetryOfEitherRoundOfAnOwnTaskDeviation_ReturnsItsReceiptAndAppendsNothing', async () => {
    const submission = heldArgs('batch-own-task-replayed', MATERIAL);
    const held = receiptOf(await settle(submission));
    expect(held.outcome).toBe('deviation-pending');
    const heldTail = (await store.query(STREAM)).length;
    expect(receiptOf(await settle(submission))).toEqual(held);
    expect(await store.query(STREAM)).toHaveLength(heldTail);

    const decision = decisionArgs('batch-own-task-replayed', held, 'accepted');
    const decided = receiptOf(await settle(decision));
    expect(decided.outcome).toBe('corrective-capsule');
    expect(decided.designRevision).toMatchObject({ priorDesignVersion: 1, nextDesignVersion: 2 });
    const tail = (await store.query(STREAM)).length;
    const blobs = await bundleBlobCount();
    expect(tail).toBeGreaterThan(heldTail);

    expect(receiptOf(await settle(decision))).toEqual(decided);
    expect(receiptOf(await settle(submission))).toEqual(held);
    expect(await store.query(STREAM)).toHaveLength(tail);
    expect(await bundleBlobCount()).toBe(blobs);
    expect(await rowsOf('design.revised')).toHaveLength(1);
    expect(await rowsOf('deviation.decided')).toHaveLength(1);
    expect(await rowsOf(INTENT_EXECUTED_EVENT)).toHaveLength(1);
    expect(await completedTasks()).toEqual(['task-verify']);
  });
});

/**
 * Each receipt that the handler returns crosses the output gate of the MCP adapter. The adapter
 * parses each envelope against the registered output schema, and it replaces a miss with
 * `INTERNAL_ERROR`. One stream gets a receipt of each of the six outcomes. Each receipt crosses the
 * gate on the first call and on the replay. It crosses whole, and in the capped form of the cap.
 * The gate returns its input when the envelope passes.
 */
describe('settle — the receipts that the MCP output gate admits', () => {
  const DELEGATING_VERSION = 110;
  const REVISING_VERSION = 120;
  const STALE_VERSION = 130;
  const SECOND_TASK = 'task-second';
  const REVISING_TASK = 'task-revising';
  const LATER_TASK = 'task-later';
  const CHOICE = {
    delegatedDecision: 'implementation-approach',
    statement: 'a table drives the parser, because the grammar has no recursion',
  };
  const DEVIATION = { deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' };

  function claimFor(taskId: string): Record<string, unknown> {
    return { taskId, fields: { passed: true, worktreePath: worktreeOf(taskId) }, evidence: [] };
  }

  function accepting(held: SettlementReceipt): Record<string, unknown>[] {
    return (held.pendingDeviations ?? []).map((pending) => ({
      deviationId: pending.deviationId,
      decision: 'accepted',
      actor: 'human:reviewer',
      rationale: 'the assumption was wrong and the change is sound',
    }));
  }

  function settleAction(): NonNullable<ReturnType<typeof findActionInRegistry>> {
    const action = findActionInRegistry('remit_orchestrate', 'settle');
    if (action === undefined) throw new Error('the settle action is not registered');
    return action;
  }

  function throughTheGate(result: ToolResult): void {
    const envelope = toEnvelope(result);
    expect(envelope.success, JSON.stringify(envelope)).toBe(true);
    expect(validateAgainstActionSchema(settleAction(), envelope)).toBe(
      envelope,
    );
  }

  async function settleTwice(args: Record<string, unknown>, outcome: SettlementOutcome): Promise<SettlementReceipt> {
    const first = await settle(args);
    const receipt = receiptOf(first);
    expect(receipt.outcome).toBe(outcome);
    const replay = await settle(args);
    expect(receiptOf(replay)).toEqual(receipt);
    for (const result of [first, replay]) {
      throughTheGate(result);
      const capped = capResponse(result, 'remit_orchestrate', 'settle');
      expect((capped._meta as { truncated?: unknown }).truncated).toBe(true);
      expect(capped.data).toStrictEqual(summarizeSettlementReceipt(receipt));
      throughTheGate(capped);
    }
    return receipt;
  }

  /**
   * The six outcomes come in order on one stream. Each request is settled twice, and the replay
   * returns the receipt of the first call. A batch with unresolved cited evidence is rejected.
   * A passing claim settles. A deviation holds a batch, and its decision settles it.
   *
   * A halted gate needs a correction. A recorded choice is accepted with rationale. A revision that
   * names a task makes the capsule of that task stale.
   *
   * The corrective receipt names the operation of the halted segment. The ledger and custody
   * agree with that reference.
   */
  it('Settle_AReceiptOfEachOutcome_CrossesTheOutputGateWholeAndCappedOnTheFirstCallAndTheReplay', async () => {
    await seedPlan();
    const delegating = withBuiltInDelegatedDecisions(capsuleWithTask(SECOND_TASK, DELEGATING_VERSION));
    const outcomes = new Set<string>();
    const settled = async (args: Record<string, unknown>, outcome: SettlementOutcome): Promise<SettlementReceipt> => {
      const receipt = await settleTwice(args, outcome);
      outcomes.add(receipt.outcome);
      return receipt;
    };

    await settled({ featureId: STREAM, capsuleVersion: 7, batchId: 'gate-rejected', claims: [failingClaim()] }, 'rejected');
    await settled({ featureId: STREAM, capsuleVersion: 7, batchId: 'gate-settled', claims: [passingClaim()] }, 'settled');
    const held = await settled(
      { featureId: STREAM, capsuleVersion: 7, batchId: 'gate-held', claims: [passingClaim()], deviations: [DEVIATION] },
      'deviation-pending',
    );
    await settled({ featureId: STREAM, capsuleVersion: 7, batchId: 'gate-held', decisions: accepting(held) }, 'settled');

    await seedPrepared({
      ...delegating,
      settlementContract: { ...delegating.settlementContract, requiredResults: [SECOND_TASK, 'task-verify'] },
    });
    const correctiveArgs = { featureId: STREAM, capsuleVersion: DELEGATING_VERSION, batchId: 'gate-corrective', claims: [claimFor(SECOND_TASK)] };
    const corrective = await settled(correctiveArgs, 'corrective-capsule');
    const [unresolved] = corrective.unresolved ?? [];
    expect(unresolved).toMatchObject({ taskId: SECOND_TASK, cause: 'verification-failed' });
    const segments = (await rowsOf(INTENT_EXECUTED_EVENT))
      .map((row) => OrchestrateIntentExecutedData.parse(row.data));
    const segment = segments.find((item) => item.operationId === unresolved?.operationId);
    expect(segment).toMatchObject({ outcome: 'failed', failedLeaf: 'check_static_analysis' });
    const verifiedTrace = (await bundleOf(corrective)).verification?.find((item) => item.taskId === SECOND_TASK);
    expect(verifiedTrace).toMatchObject({ outcome: 'failed', operationId: segment?.operationId });

    await seedPassingStaticAnalysis(SECOND_TASK);
    await settled(
      {
        featureId: STREAM,
        capsuleVersion: DELEGATING_VERSION,
        batchId: 'gate-rationale',
        claims: [{ ...claimFor(SECOND_TASK), rationale: [CHOICE] }],
      },
      'accepted-with-rationale',
    );

    await seedPrepared(capsuleWithTask(LATER_TASK, STALE_VERSION));
    await seedPrepared(withMaterialEnvelope(capsuleWithTask(REVISING_TASK, REVISING_VERSION)), [LATER_TASK]);
    await seedPassingStaticAnalysis(REVISING_TASK);
    const revising = await settled(
      {
        featureId: STREAM,
        capsuleVersion: REVISING_VERSION,
        batchId: 'gate-revising',
        claims: [claimFor(REVISING_TASK)],
        deviations: [{ ...DEVIATION, affectedTasks: [LATER_TASK] }],
      },
      'deviation-pending',
    );
    const revised = await settled(
      { featureId: STREAM, capsuleVersion: REVISING_VERSION, batchId: 'gate-revising', decisions: accepting(revising) },
      'settled',
    );
    expect(revised.designRevision?.deviationIds).toHaveLength(1);
    await settled(
      { featureId: STREAM, capsuleVersion: STALE_VERSION, batchId: 'gate-stale', claims: [claimFor(LATER_TASK)] },
      'recompile-required',
    );

    expect([...outcomes].sort()).toStrictEqual([...SETTLEMENT_OUTCOMES].sort());
  });
});

/**
 * The text of the settle action that an agent reads, and the reason that its contract gives for
 * the requirements dimension. The verdict reads three facts of the current stream. The description
 * names two of them, and the reason names all three. The output schema states each outcome.
 */
describe('settle — the text of the action', () => {
  function settleAction(): (typeof settleActions)[number] {
    const action = settleActions.find((candidate) => candidate.name === 'settle');
    if (action === undefined) throw new Error('the settle action is not registered');
    return action;
  }

  /**
   * The earlier text said that the terms never come from current state, which hid the two reads.
   * A later text said that a claim that a revision names rejects the batch. That batch is stale,
   * not rejected, and a failed verification no longer rejects the tasks that passed.
   *
   * A third text said that a batch with no finding runs the segments, and that a halt needs a
   * correction. A claim that reports its task as not completed is a finding, and the segments of
   * the completed claims still run. Such a claim needs a correction too.
   *
   * A fourth text said that each halt needs a correction. Only a gate halt does. A halt that is not
   * a gate verdict fails the call with no verdict.
   */
  it('SettleAction_ItsDescription_SaysTheVerdictReadsTaskStandingAndLaterRevisions', () => {
    const { description } = settleAction();
    expect(description).not.toMatch(/never from current state|rejects the batch|REJECTED batch/);
    expect(description).toMatch(/revision that names a claimed or unfinished required task (?:gives|returns) `?recompile-required/);
    expect(description).toMatch(/prepare again/i);
    expect(description).toMatch(/completion gates in each claimed worktree|in-scope completed claim's task-completion segment/);
    expect(description).toMatch(/(?:failed gates or incomplete claims return|a gate halt or a claim not `completed` gives) (?:a )?`?corrective-capsule/i);
    expect(description).toMatch(/passing tasks stay complete|tasks that pass are complete/i);
    expect(description).toMatch(/every verdict is a successful call|a successful call can return a failing verdict/i);
  });

  /**
   * The description of the action is at its budget, so the output schema states the call that
   * follows each outcome. An outcome that the list gains with no entry in the text fails here.
   * The text counts twice against the response budget of `describe`, so it is short. The delegate
   * skill gives each outcome in full.
   *
   * Three outcomes follow one sentence, which says that they verify nothing at their read and what
   * `acceptedTasks` lists under them. A receipt of an earlier build can carry `rejected` after a
   * verification. A claim with a status has no shape fault. The entry of `accepted-with-rationale`
   * does not say that no batch gets it. Each call comes from the outcome rules, and the
   * `designRevision` rule is stated once for all outcomes.
   */
  it('SettleAction_ItsOutputSchema_StatesEachOutcomeAndTheCallThatFollows', () => {
    const guides = descriptionsIn(zodToJsonSchema(settleAction().outputSchema)).filter((text) =>
      text.includes('`settled`: '),
    );
    expect(guides).toHaveLength(1);
    const guide = guides[0] ?? '';
    expect(SETTLEMENT_OUTCOMES).toHaveLength(6);
    for (const outcome of SETTLEMENT_OUTCOMES) {
      expect(guide, `the text states no entry for ${outcome}`).toContain(`\`${outcome}\`: `);
    }
    expect(guide).toContain('`settled`: each required task is complete');
    expect(guide).toContain('`accepted-with-rationale`: `settled`, and a claim records a delegated choice');
    expect(guide).not.toContain('not returned');
    expect(guide).toContain('`corrective-capsule`: the tasks that passed are complete');
    expect(guide).toContain('Settle a new batchId on the same capsule with only the `unresolved` tasks');
    expect(guide).not.toContain('With a `designRevision`, prepare first');
    expect(guide.split('`designRevision`')).toHaveLength(2);
    expect(guide.endsWith('Any outcome with a `designRevision`: as `recompile-required`')).toBe(true);
    expect(guide).toContain('`rejected`: settle the correction under a new batchId');
    expect(guide).toContain('`deviation-pending`: settle the same batchId with `decisions` only');
    expect(guide).toContain('`recompile-required`: prepare, then settle under the new capsule');
    const entries = new Map(
      guide.split(/(?=`[a-z-]+`: |At their read |Any outcome )/).map((part) => [part.slice(0, part.indexOf(': ')), part]),
    );
    for (const outcome of SETTLEMENT_OUTCOMES) {
      const entry = entries.get(`\`${outcome}\``) ?? '';
      const { next } = SETTLEMENT_OUTCOME_RULES[outcome];
      if (next === 'none') {
        expect(entry, `the text gives ${outcome} a call`).not.toMatch(/\b(settle|prepare)\b/i);
        continue;
      }
      const sentence = `${next.charAt(0).toUpperCase()}${next.slice(1)}`;
      expect(
        entry === `\`${outcome}\`: ${next}. ` || entry.endsWith(`. ${sentence}. `),
        `the text gives ${outcome} a call that is not its rule: ${entry}`,
      ).toBe(true);
    }

    expect(guide).not.toContain('no shape fault');
    expect(guide).not.toContain('The next three verify nothing');
    const unverified = 'At their read the next three verify nothing, and `acceptedTasks` lists claims with no finding. ';
    const [verifiedPart, unverifiedPart, ...rest] = guide.split(unverified);
    expect(rest).toEqual([]);
    const entriesIn = (part: string | undefined): SettlementOutcome[] =>
      SETTLEMENT_OUTCOMES.filter((outcome) => part?.includes(`\`${outcome}\`: `) === true);
    expect(entriesIn(verifiedPart)).toEqual(['settled', 'corrective-capsule', 'accepted-with-rationale']);
    expect(entriesIn(unverifiedPart)).toEqual(['rejected', 'deviation-pending', 'recompile-required']);
    expect(entriesIn(verifiedPart).every((outcome) => outcomeVerifies(outcome))).toBe(true);
    expect(entriesIn(unverifiedPart).some((outcome) => outcomeVerifies(outcome))).toBe(false);
  });

  /** The earlier reason called a read at settlement the dependency that a capsule removes. */
  it('SettleAction_ItsRequiresRationale_NoLongerSaysTheVerdictReadsNoCurrentState', () => {
    const requires = settleAction().actionContract.requires;
    if (requires.kind !== 'none') throw new Error('the settle action declares requirements');
    expect(requires.because).not.toContain('current-state dependency');
    expect(requires.because).toContain('no prior gate or approval floor');
    expect(requires.because).toContain('The verdict does read three facts of the current stream');
    expect(requires.because).toContain('the plan standing of a task a deviation names');
    expect(requires.because).toContain('each design revision recorded after the capsule');
    expect(requires.because).toContain('the completion row of a required task the batch does not claim');
  });
});
