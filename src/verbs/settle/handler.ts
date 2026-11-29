/**
 * `settle`: the adjudication endpoint. One call judges one batch of claims against the capsule that the batch ran under,
 * and records one verdict. A refused batch is still a settlement: it returns success with `outcome: 'rejected'`.
 *
 * The adjudication bundle goes into content-addressed custody first, and only then does the record that names it commit.
 * A failed bundle write fails the whole settlement, with no settlement claim and no record. Settlement reads the pinned
 * capsule back from custody, and it only compares a submitted capsule with the record.
 *
 * A batch that the shape pass does not stop is verified task by task. Of the halts of a segment, only one at a gate leaf
 * leaves its task unresolved, also if the gate did not run. Completion wins. A decision round that accepts a material
 * deviation also commits one design revision, numbered inside the write transaction.
 *
 * The operation claim derives from the batch identity, so a resubmitted batch gets its existing verdict. The commit can
 * also move the phase. It decides on the ledger fold of its own rows, under the pinned definition. It moves only on one
 * plain explicit edge out of the batch step. The rows of the move come before the record, and settle then levels the
 * state document.
 */

import { createHash } from 'node:crypto';
import * as path from 'node:path';

import type { WorkflowDefinitionV1 } from '@lvlup-sw/strategos-contracts';

import { capsuleDigest } from '../../contract/capsule/capsule-digest.js';
import { resolveCapsuleReferences } from '../../contract/capsule/capsule-references.js';
import {
  ExarchosCapsuleV1Schema,
  TaskVerificationCoordinateSchema,
  type CapsuleScope,
  type ExarchosCapsuleV1,
} from '../../contract/capsule/exarchos-capsule.js';
import { assertNever } from '../../contract/error-families.js';
import { SharedStableIdSchema } from '../../contract/ir/admission-ir.js';
import { canonicalJson, requestDigest as canonicalRequestDigest } from '../../contract/request-context.js';
import type { DispatchContext } from '../../dispatch/core/dispatch.js';
import { runExclusivePerOperation } from '../../dispatch/core/operation-serializer.js';
import { outerCorrelation, stampFromAmbient } from '../../dispatch/core/outer-correlation.js';
import { resolveSubjectStream } from '../../dispatch/core/subject-stream.js';
import { runWithDispatchContext } from '../../dispatch/dispatch-context.js';
import { OperationDigestMismatchError, type DecideOnceStoredEvent, type EventInput } from '../../events/atomic-appender.js';
import { EXECUTION_SETTLED_SETTLEMENT, type BundleRefV1 } from '../../events/bundle/digest-references.js';
import type { RunBundleStore } from '../../events/bundle/run-bundle-store.js';
import { migrateEvents } from '../../events/event-migration.js';
import type { EventStore } from '../../events/store.js';
import {
  DesignRevisedData,
  DeviationDecidedData,
  DeviationProposedData,
  ExecutionSettledData,
  type ExecutionSettled,
  type WorkflowEvent,
} from '../../events/schemas.js';
import type { ToolResult } from '../../format.js';
import { orchestrateLogger } from '../../logger.js';
import { rowStatusByTask, foldGuardInput, foldWorkflowState } from '../../projections/guard-input/fold.js';
import { canonicalPath, processObservationalGitPath } from '../../utils/git-tree.js';
import { observeConstrainedClaimedTree } from './claimed-tree.js';
import { evidenceArtifactResolver } from '../../workflow/admission/evidence-artifact.js';
import { decide, type EdgeVerdict } from '../../workflow/decide/decide.js';
import { compileDecideDefinition, type DecideDefinition, type DecideEdge } from '../../workflow/decide/edges.js';
import { frozenFloorOf, mergeFloors, phaseMoveEvents, statedCoordinate } from '../../workflow/decide/emit.js';
import { phaseRowsOf } from '../../workflow/decide/rows.js';
import { pinnedExtensionOf, transitionOptionsOf } from '../../workflow/decide/pinned.js';
import { validateExtension } from '../../workflow/definitions/extension.js';
import { stageKindOf } from '../../workflow/definitions/step-locator.js';
import { allocatePhaseAttemptId, readPhaseAttemptId } from '../../workflow/phase-attempt-id.js';
import {
  levelPhaseInStateDocument,
  markTasksCompleteInStateDocument,
  type TaskStatusSyncOutcome,
} from '../../workflow/state-store.js';
import type { VerificationProfile } from '../../workflow/verification/profile.js';
import { compileIntent } from '../execute/compile.js';
import { recoverSegmentInput, handleExecuteIntent, type ExecuteIntentDeps } from '../execute/executor.js';
import type { IntentReceipt } from '../execute/types.js';
import { readGateRowMarks, SKIPPED_BY_POLICY } from '../gates/gate-utils.js';
import { DESIGN_REVISED_TYPE, designVersionOf } from '../prepare/design-version.js';
import { readPlannedTask } from '../prepare/partition-tasks.js';
import { checkoutProjectConfig, configDigestAt, GIT_SCOPE } from '../prepare/prepare-scope.js';
import { preparedRecordOf } from '../prepare/prepared-record.js';
import { currentStandingProofs, loadPreparedCustody, recheckPreparedAuthority, selectPreparedAuthority, type PreparedAuthority } from '../../workflow/capsule/prepared-custody.js';
import { SettlementReceiptData } from './schemas.js';
import { resolveWorkflowState } from '../resolve-state.js';
import {
  outcomeVerifies,
  adjudicateSettlement,
  type IntegrationFailure,
  type ProposedDeviation,
  type SettlementClaim,
  type SettlementEvidence,
  type SettlementOutcome,
  SETTLEMENT_OUTCOME_RULES,
  type TaskStanding,
  type UnresolvedTask,
} from './adjudicate.js';
import {
  claimOfRequest, claimOfTrace, claimTraceOf, criticClaimOfRequest, criticOfTrace, criticTraceOf,
  documentClaimsOfRequest, documentsOfTraces, documentTracesOf,
} from './claim-codec.js';
import type { DocumentClaim, DocumentObservation } from './document-stage.js';
import { criticStageOf, type CriticClaim } from './critic.js';
import { settlementReceiptWithinBudget } from './economy.js';
import {
  decodeSettlementBundle,
  encodeSettlementBundle,
  settlementBundleArtifactId,
  SETTLEMENT_BUNDLE_KIND,
  SETTLEMENT_BUNDLE_VERSION,
  type SettlementBundleV1,
} from './settlement-bundle.js';
import { worktreeBreach, type ClaimedTree } from './settle-scope.js';
import { taskGraphOrder } from './dag-scheduler.js';
import { resolveTaskStanding } from './task-standing.js';
import {
  type StandingProof,
  settlementClaimKey,
  verificationOperationId,
  completedTasksOf,
  haltIsGateVerdict,
  judgementKey,
  judgeSettlement,
  recordedCompleteTasks,
  settlementFactsOf,
  type CitedRecord,
  type EvidenceCheck,
  type SettlementInputs,
  type SettlementJudgement,
  type VerificationRun,
} from './settlement-reads.js';
import {
  MAX_AFFECTED_TASKS_PER_DEVIATION,
  MAX_DEVIATIONS_PER_BATCH,
  type PendingDeviation,
  type PhaseMove,
  type PhaseMoveHop,
  type SettledCapsuleIdentity,
  type SettledCritic,
  type SettlementDecision,
  type SettlementDesignRevision,
  type SettlementReceipt,
  type SettlementTraceQualifier,
  type SettlementUnresolvedTask,
  type SettlementVerificationTrace,
} from './types.js';
import { compilerPolicy } from '../../contract/capsule/compiler-policy.js';
import { HostedAdequacyPending, hostedPendingResult } from '../gates/gate-runner.js';
import { integrationAttemptIntact, integrationRefusal, runIntegrationAttempt, unresolvedIntegrationMessage } from './integration-attempts.js';
import { observeDocumentTrees, observeIntegration, observeIntegrationDiff } from './integration-observation.js';
import { runCriticSegment } from './critic-segment.js';

/** The runbook every accepted task's verification is compiled from. */
const TASK_COMPLETION_INTENT = 'task-completion';

/** The divergence facts a settlement leaves, stamped from one place. */
const DEVIATION_PROPOSED_TYPE = 'deviation.proposed';
const DEVIATION_DECIDED_TYPE = 'deviation.decided';

/**
 * The round that decides the deviations of a held batch. There is one round,
 * because a decision covers every deviation that the batch waits on. A decided
 * batch is not held again.
 */
const DECISION_ROUND = 1;

/**
 * The collaborators of settlement. `execute` is the collaborator set of the
 * executor, because task verification is the executor task-completion segment.
 * It is required, so that settlement cannot accept a claim it did not verify.
 * `bundleStore` is a test seam.
 */
export interface SettleDeps {
  readonly execute: ExecuteIntentDeps;
  readonly bundleStore?: RunBundleStore;
}

function invalid(message: string): ToolResult {
  return { success: false, error: { code: 'INVALID_INPUT', message } };
}

function refused(code: string, message: string): ToolResult {
  return { success: false, error: { code, message } };
}

function readString(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The replay comparison key, over the capsule identity and the batch contents.
 * The encoding is canonical, so two encodings that differ only in key order
 * are one request. A batch with no critic claim and no document claim keeps the key of an earlier build.
 */
function requestDigestOf(
  streamId: string,
  identity: SettledCapsuleIdentity,
  claims: readonly SettlementClaim[],
  deviations: readonly ProposedDeviation[],
  critic?: CriticClaim,
  documents?: readonly DocumentClaim[],
): string {
  return canonicalRequestDigest({ streamId, identity, claims, deviations, ...(critic === undefined ? {} : { critic }),
    ...(documents === undefined ? {} : { documents }) });
}

/** The decision round's replay comparison key: the decisions, over the same identity. */
function decisionDigestOf(
  streamId: string,
  identity: SettledCapsuleIdentity,
  decisions: readonly SettlementDecision[],
): string {
  return canonicalRequestDigest({ streamId, identity, round: DECISION_ROUND, decisions });
}

/**
 * A deviation in its normal form. The affected ids are sorted and unique, and an empty list is
 * absent. The deviation id, the request digest and the settlement bundle all hold this form. Thus
 * two spellings of one deviation are one request, and a decision round computes the same id.
 */
function normalDeviation(
  deviationKind: string,
  statement: string,
  affectedTasks: readonly string[] | undefined,
  proposedChange: string | undefined,
): ProposedDeviation {
  const affected = [...new Set(affectedTasks ?? [])].sort();
  return {
    deviationKind,
    statement,
    ...(affected.length > 0 ? { affectedTasks: affected } : {}),
    ...(proposedChange !== undefined ? { proposedChange } : {}),
  };
}

/**
 * The id of a deviation, derived from its batch and its content. The decision
 * round names it without restating it. The same deviation in a new batch is a
 * new proposal.
 *
 * The affected tasks and the proposed change are part of the content only when
 * the deviation carries them. A deviation with neither keeps the id that the
 * earlier build gave it, so a batch held by that build is still decided.
 */
export function deviationIdOf(identity: SettledCapsuleIdentity, deviation: ProposedDeviation): string {
  const key = canonicalJson({
    workflowId: identity.workflowId,
    capsuleVersion: identity.capsuleVersion,
    batchId: identity.batchId,
    deviationKind: deviation.deviationKind,
    statement: deviation.statement,
    ...(deviation.affectedTasks !== undefined ? { affectedTasks: deviation.affectedTasks } : {}),
    ...(deviation.proposedChange !== undefined ? { proposedChange: deviation.proposedChange } : {}),
  });
  return `dev:${createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 24)}`;
}

/**
 * What a held batch waits on, as the decision round is asked to answer it. An entry names the
 * affected tasks and never the proposed change, which stays in the settlement bundle.
 */
function pendingDeviationsOf(
  identity: SettledCapsuleIdentity,
  deviations: readonly ProposedDeviation[],
): PendingDeviation[] {
  return deviations.map((deviation) => ({
    deviationId: deviationIdOf(identity, deviation),
    deviationKind: deviation.deviationKind,
    statement: deviation.statement,
    ...(deviation.affectedTasks !== undefined ? { affectedTasks: deviation.affectedTasks } : {}),
  }));
}

/** What one design revision records about its deviations: both lists sorted, and each task once. */
interface DesignRevisionContent {
  readonly deviationIds: readonly string[];
  readonly affectedTasks: readonly string[];
}

/**
 * The content of the design revision of one round, or undefined when the round revises nothing.
 * `revising` is the accepted material deviations of the round that name no finished task. One revision covers them all.
 */
function designRevisionContentOf(
  identity: SettledCapsuleIdentity,
  revising: readonly ProposedDeviation[],
): DesignRevisionContent | undefined {
  if (revising.length === 0) return undefined;
  return {
    deviationIds: revising.map((deviation) => deviationIdOf(identity, deviation)).sort(),
    affectedTasks: [...new Set(revising.flatMap((deviation) => deviation.affectedTasks ?? []))].sort(),
  };
}

/** The revision row of one round, and the entry that the receipt of the round carries for it. */
interface DesignRevisionCommit {
  readonly row: EventInput;
  readonly receipt: SettlementDesignRevision;
}

/** The settle call and the batch that a fact of the divergence loop belongs to. */
interface SettlementOfFact {
  readonly operationId: string;
  readonly workflowId: string;
  readonly capsuleVersion: number;
  readonly batchId: string;
}

/**
 * Numbers one design revision and builds its row. `committed` is the stream as the write
 * transaction reads it, so the prior version counts committed rows only. Thus two settlements on
 * one stream record consecutive versions, and never the same version twice.
 *
 * `stamp` carries the type, the timestamp and the correlation of the row. `ref` is the settlement
 * bundle of the round, which is in custody before the row commits.
 */
function designRevisionOf(
  committed: readonly { readonly type: string; readonly data?: unknown }[],
  content: DesignRevisionContent,
  stamp: EventInput,
  settlement: SettlementOfFact,
  ref: BundleRefV1,
): DesignRevisionCommit {
  const priorDesignVersion = designVersionOf(committed);
  const receipt: SettlementDesignRevision = {
    priorDesignVersion,
    nextDesignVersion: priorDesignVersion + 1,
    deviationIds: content.deviationIds,
  };
  return {
    row: {
      ...stamp,
      data: DesignRevisedData.parse({
        ...settlement,
        ...receipt,
        affectedTasks: content.affectedTasks,
        bundleRefs: [ref],
      }),
    },
    receipt,
  };
}

type HeldOriginFence = (rows: readonly { readonly streamId: string; readonly sequence: number }[], lookup: (operationId: string) => unknown) => boolean;

type HeldBatchLookup =
  | {
      readonly kind: 'held';
      readonly recheck?: HeldOriginFence;
      readonly claims: SettlementClaim[];
      readonly deviations: ProposedDeviation[];
      readonly critic?: CriticClaim;
      readonly documents?: readonly DocumentClaim[];
    }
  | { readonly kind: 'not-settled' }
  | { readonly kind: 'not-held'; readonly outcome: SettlementOutcome };

/** Held input authority must come from one original claim, its actual members and its custody. */
function requireHeld(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid held origin: ${message}`);
}

/** Authenticate the original compiler-8 submission and retain its exact rows and claim for commit. */
async function authenticatedHeldBatch(ctx: DispatchContext, streamId: string, identity: SettledCapsuleIdentity,
  bundles: RunBundleStore): Promise<HeldBatchLookup> {
  const rows = await ctx.eventStore.query(streamId);
  const operationId = settlementClaimKey(streamId, identity);
  const claim = ctx.eventStore.getAppender().ensureSqliteBackendSync().lookupOperationClaim(operationId);
  if (claim === undefined) {
    requireHeld(!rows.some(row => row.type === EXECUTION_SETTLED_SETTLEMENT.type
      && isRecord(row.data) && row.data.workflowId === identity.workflowId
      && row.data.capsuleVersion === identity.capsuleVersion && row.data.batchId === identity.batchId), 'the original operation claim is missing');
    return { kind: 'not-settled' };
  }
  const receipt = SettlementReceiptData.parse(claim.result);
  requireHeld(claim.streamId === streamId && receipt.streamId === streamId && receipt.operationId === operationId
    && receipt.requestDigest === claim.requestDigest && canonicalJson(receipt.capsule) === canonicalJson(identity)
    && (receipt.round ?? 0) === 0, 'the original receipt identity differs');
  requireHeld(Array.isArray(claim.sequences) && Array.isArray(claim.eventIds) && Array.isArray(claim.timestamps)
    && claim.sequences.length > 0 && claim.sequences.length === claim.eventIds.length && claim.sequences.length === claim.timestamps.length
    && new Set(claim.sequences).size === claim.sequences.length && new Set(claim.eventIds).size === claim.eventIds.length,
  'the original claim membership is invalid');
  const members = claim.sequences.map((sequence, index) => {
    const matching = rows.filter(row => row.streamId === streamId && row.sequence === sequence);
    const row = matching[0]; const eventId = row !== undefined && 'eventId' in row ? row.eventId : undefined;
    requireHeld(matching.length === 1 && row !== undefined && typeof eventId === 'string' && eventId.length > 0
      && eventId === claim.eventIds[index] && row.timestamp === claim.timestamps[index], 'an original claim member is missing or changed');
    return row;
  });
  const terminals = members.filter(row => row.type === EXECUTION_SETTLED_SETTLEMENT.type);
  const terminal = terminals[0];
  requireHeld(terminals.length === 1 && terminal !== undefined && receipt.tailSequence === terminal.sequence,
    'the original terminal member is ambiguous');
  const record = ExecutionSettledData.parse(terminal.data);
  requireHeld(record.operationId === operationId && record.workflowId === identity.workflowId
    && record.capsuleVersion === identity.capsuleVersion && record.batchId === identity.batchId
    && record.definitionVersion === identity.definitionVersion && (record.round ?? 0) === 0
    && record.outcome === receipt.outcome && record.requestDigest === claim.requestDigest
    && canonicalJson(record.acceptedTasks) === canonicalJson(receipt.acceptedTasks)
    && canonicalJson(record.adjudicated) === canonicalJson(receipt.adjudicated)
    && canonicalJson(record.bundleRefs) === canonicalJson(receipt.bundleRefs), 'the terminal differs from its original receipt');
  if (!SETTLEMENT_OUTCOME_RULES[receipt.outcome].holds) return { kind: 'not-held', outcome: receipt.outcome };
  const ref = record.bundleRefs[0]; requireHeld(ref !== undefined, 'the original custody reference is missing');
  const bundle = decodeSettlementBundle(await bundles.resolve(ref.digest));
  requireHeld(bundle.streamId === streamId && bundle.operationId === operationId && bundle.round === undefined
    && canonicalJson(bundle.capsule) === canonicalJson(identity) && bundle.outcome === receipt.outcome
    && bundle.requestDigest === claim.requestDigest && bundle.settledAt === terminal.timestamp && canonicalJson(bundle.acceptedTasks) === canonicalJson(receipt.acceptedTasks)
    && canonicalJson(bundle.findings) === canonicalJson(receipt.findings)
    && canonicalJson(bundle.adjudicated) === canonicalJson(receipt.adjudicated)
    && (bundle.decisions === undefined || bundle.decisions.length === 0), 'the original custody differs from its receipt');
  const claims = bundle.claims.map(claimOfTrace);
  const deviations = bundle.deviations.map(held => normalDeviation(held.deviationKind, held.statement, held.affectedTasks, held.proposedChange));
  const critic = bundle.criticClaim === undefined ? undefined : criticOfTrace(bundle.criticClaim);
  const documents = bundle.documentClaims === undefined ? undefined : documentsOfTraces(bundle.documentClaims);
  requireHeld(requestDigestOf(streamId, identity, claims, deviations, critic, documents) === claim.requestDigest
    && canonicalJson(pendingDeviationsOf(identity, deviations)) === canonicalJson(receipt.pendingDeviations),
  'the recovered original inputs do not reproduce the held request');
  const capturedClaim = canonicalJson(claim);
  const capturedRows = members.map(row => ({ sequence: row.sequence, value: canonicalJson(row) }));
  return { kind: 'held', claims, deviations, ...(critic === undefined ? {} : { critic }),
    ...(documents === undefined ? {} : { documents }), recheck: (currentRows, lookup) => {
    try {
      return canonicalJson(lookup(operationId)) === capturedClaim && capturedRows.every(member => {
        const matching = currentRows.filter(row => row.streamId === streamId && row.sequence === member.sequence);
        return matching.length === 1 && canonicalJson(matching[0]) === member.value;
      });
    } catch { return false; }
  } };
}

/**
 * The batch that a decision round adjudicates, read back from the record of the
 * submitting round and its bundle. A decision carries no claims, so nothing can
 * replace the held claims. The submitting record is the one with no round.
 * The claim codec gives each held claim back whole, so a claim that is not completed stays so.
 */
async function heldBatch(
  ctx: DispatchContext,
  streamId: string,
  identity: SettledCapsuleIdentity,
  bundleStore?: RunBundleStore,
): Promise<HeldBatchLookup> {
  const rows = await ctx.eventStore.query(streamId, { type: EXECUTION_SETTLED_SETTLEMENT.type });
  let record: ExecutionSettled | undefined;
  for (const row of rows) {
    const parsed = ExecutionSettledData.safeParse(row.data);
    if (!parsed.success) continue;
    const settled = parsed.data;
    if (
      settled.workflowId !== identity.workflowId ||
      settled.capsuleVersion !== identity.capsuleVersion ||
      settled.batchId !== identity.batchId ||
      settled.round !== undefined
    ) {
      continue;
    }
    record = settled;
  }
  if (record === undefined) return { kind: 'not-settled' };
  if (!SETTLEMENT_OUTCOME_RULES[record.outcome].holds) return { kind: 'not-held', outcome: record.outcome };
  const ref = record.bundleRefs[0];
  if (ref === undefined) {
    throw new Error(
      `the held record for batch '${identity.batchId}' of capsule v${identity.capsuleVersion} on ` +
        `'${streamId}' references no bundle, so the batch it held cannot be read back`,
    );
  }
  const bundles = bundleStore ?? ctx.eventStore.bundleStore;
  const bundle = decodeSettlementBundle(await bundles.resolve(ref.digest));
  return {
    kind: 'held',
    claims: bundle.claims.map(claimOfTrace),
    deviations: bundle.deviations.map((held) =>
      normalDeviation(held.deviationKind, held.statement, held.affectedTasks, held.proposedChange),
    ),
    ...(bundle.criticClaim === undefined ? {} : { critic: criticOfTrace(bundle.criticClaim) }),
    ...(bundle.documentClaims === undefined ? {} : { documents: documentsOfTraces(bundle.documentClaims) }),
  };
}

/**
 * Wrap a receipt as a success, with the warnings of the call. `ToolResult.data` is `unknown`, so no
 * cast is necessary.
 */
function receiptResult(receipt: SettlementReceipt, warnings: readonly string[] = []): ToolResult {
  return { success: true, data: receipt, ...(warnings.length > 0 ? { warnings } : {}) };
}

type PlanStandingLookup =
  | { readonly ok: true; readonly standingOf: (taskId: string) => TaskStanding }
  | { readonly ok: false; readonly error: ToolResult };

/**
 * How each task stands in the current plan, for the tasks that a deviation names. The plan is the
 * resolved workflow state, not the capsule, so a task planned after the compilation can be named.
 *
 * A task is finished when the plan reader shows it complete. The judgement adds the completion rows
 * from its facts. The reader takes one entry at a time. A refused entry is skipped, so it cannot
 * hide another task, and its own id is unknown with the refusal.
 *
 * A state that does not resolve returns the error of the resolver. The round that submits the batch
 * fails on that error. The decision round reads the standing from the completion facts only.
 */
async function planStandingLookup(ctx: DispatchContext, streamId: string): Promise<PlanStandingLookup> {
  const resolved = await resolveWorkflowState({ featureId: streamId, eventStore: ctx.eventStore });
  if ('error' in resolved) return { ok: false, error: resolved.error };
  const entries: readonly unknown[] = Array.isArray(resolved.state.tasks) ? resolved.state.tasks : [];
  const complete = new Map<string, boolean>();
  const refusals = new Map<string, string>();
  for (const [index, entry] of entries.entries()) {
    const read = readPlannedTask(entry, index);
    if ('code' in read) {
      if (isRecord(entry) && typeof entry.id === 'string') refusals.set(entry.id, read.message);
      continue;
    }
    complete.set(read.id, read.complete || complete.get(read.id) === true);
  }
  return {
    ok: true,
    standingOf: (taskId: string): TaskStanding => {
      if (complete.get(taskId) === true) return { kind: 'finished' };
      if (complete.has(taskId)) return { kind: 'pending' };
      const unreadable = refusals.get(taskId);
      return unreadable === undefined ? { kind: 'unknown' } : { kind: 'unknown', unreadable };
    },
  };
}

/**
 * Folds the design revision rows of a stream, and throws on a row that the row schema refuses.
 * A round that revises the design numbers its revision with the same fold inside its write
 * transaction, and verification completes tasks before that transaction. The call folds the rows
 * that it reads before verification, so a damaged row fails the call before any task completes.
 *
 * The commit folds the rows again inside its write transaction. The number of the revision comes
 * from those rows.
 */
function checkRevisionRowsFold(rows: readonly { readonly type: string; readonly data?: unknown }[]): void {
  designVersionOf(rows);
}

/**
 * Bring the state document level with the tasks that the stream shows complete.
 * The transition guards read `state.tasks[].status` from the document, so a
 * completion fact admits nothing until the document agrees.
 *
 * The composed leaf syncs the document when it leaves the fact. This function
 * covers a task complete before the batch, and a replay after a failed write.
 * The document is level when it lists every task as complete, or when it is
 * missing. The function logs each other outcome.
 */
async function bringDocumentLevel(
  stateDir: string,
  streamId: string,
  taskIds: readonly string[],
): Promise<TaskStatusSyncOutcome> {
  const outcome = await markTasksCompleteInStateDocument(path.join(stateDir, `${streamId}.state.json`), taskIds);
  const level =
    ((outcome.kind === 'synced' || outcome.kind === 'unchanged') && outcome.missing.length === 0) ||
    (outcome.kind === 'skipped' && outcome.reason === 'no-document');
  if (!level) {
    orchestrateLogger.warn(
      { streamId, taskIds, outcome },
      'settle: the state document the transition guards read is not level with the completed tasks',
    );
  }
  return outcome;
}

/**
 * The warning for the tasks that the state document does not list. The stream records each of them
 * complete, and the document does not show it. A missing document gives no warning, because a
 * tracked workflow can have none.
 */
function missingTaskWarnings(sync: Exclude<TaskStatusSyncOutcome, { kind: 'failed' }>): string[] {
  if ((sync.kind === 'skipped' && sync.reason === 'no-document') || sync.missing.length === 0) return [];
  const named = sync.missing.map((taskId) => JSON.stringify(taskId)).join(', ');
  return [`the stream records ${named} complete, and the state document lists no entry to mark`];
}

/**
 * The steps that a `STATE_SYNC_FAILED` refusal of settle names, in order. A version gap in the
 * stored document fails each retry, so the last step ends the loop.
 */
const DOCUMENT_REPAIR_STEPS =
  'Ask a maintainer to repair access to the legacy state document or restore it from a valid backup. ' +
  'After repair, retry the same batch with exarchos settle.';

/**
 * The refusal when the state document cannot follow the facts. The facts stand. A recorded verdict
 * goes on `error.settlementReceipt`, because a failed envelope carries no `data`.
 */
function documentNotLevel(
  sync: Extract<TaskStatusSyncOutcome, { kind: 'failed' }>,
  what: string,
  then: string,
  receipt?: SettlementReceipt,
): ToolResult {
  return {
    success: false,
    error: {
      code: 'STATE_SYNC_FAILED',
      message:
        `${what}, but the state document the transition guards read could not be updated after ` +
        `${sync.attempts} attempt(s): ${sync.error}. ${then}`,
      ...(receipt !== undefined ? { settlementReceipt: settlementReceiptWithinBudget(receipt) } : {}),
    },
  };
}

/** The task ids of a message, each in quotes, in the order of the list. */
function namedTasks(taskIds: readonly string[]): string {
  return taskIds.map((taskId) => JSON.stringify(taskId)).join(', ');
}

/**
 * Brings the state document level for the tasks that a round settles as already complete, and adds
 * the warnings of the sync. It returns the refusal when the document cannot follow the facts, and
 * undefined otherwise. `what` says how the stream records the tasks, and it starts the refusal.
 */
async function levelCompleteTasks(
  stateDir: string,
  streamId: string,
  taskIds: readonly string[],
  what: string,
  warnings: string[],
): Promise<ToolResult | undefined> {
  if (taskIds.length === 0) return undefined;
  const sync = await bringDocumentLevel(stateDir, streamId, taskIds);
  switch (sync.kind) {
    case 'failed':
      return documentNotLevel(sync, what, `Nothing was adjudicated. ${DOCUMENT_REPAIR_STEPS}`);
    case 'synced':
    case 'unchanged':
    case 'skipped':
      warnings.push(...missingTaskWarnings(sync));
      return undefined;
    default:
      return assertNever(sync, 'state document sync outcome');
  }
}

/**
 * The most attempts of one settle call. An attempt whose reads change before its commit appends
 * nothing, and the next attempt reads again. The runs of the segments stay with the call.
 */
const MAX_SETTLE_ATTEMPTS = 3;

/**
 * The signal that the reads of an attempt changed before its commit. The commit throws it inside its
 * write transaction, so the transaction appends nothing. The call then starts its next attempt.
 */
class SettlementReadsChanged extends Error {
  constructor(batchLabel: string) {
    super(`the reads that decide the verdict of ${batchLabel} changed before its commit`);
    this.name = 'SettlementReadsChanged';
  }
}

/** Corrupt current standing cannot become an absent task or a new accepted outcome. */
class SettlementStandingCorrupt extends Error {}

/**
 * The blob checks of cited records, added to the checks that the call made before. A record is
 * intact when each blob that it names resolves in the evidence store. A record that names a missing
 * blob is not evidence. The fold of the stream decides which cited reference has a record.
 */
async function checkedEvidence(
  stateDir: string,
  records: readonly CitedRecord[],
  earlier: ReadonlyMap<string, EvidenceCheck>,
): Promise<ReadonlyMap<string, EvidenceCheck>> {
  if (records.length === 0) return earlier;
  const checks = new Map(earlier);
  const resolver = evidenceArtifactResolver(stateDir);
  for (const { key, record } of records) {
    let intact = true;
    for (const reference of record.evidence.artifactRefs ?? []) {
      try {
        await resolver.resolve(reference);
      } catch {
        intact = false;
        break;
      }
    }
    checks.set(key, { record, intact });
  }
  return checks;
}

/**
 * The part of a claim that a verification segment reads: the task and its result fields. The type
 * holds no rationale, no status and no evidence, so none of them can reach the segment arguments.
 */
type SegmentClaim = Pick<SettlementClaim, 'taskId' | 'fields'>;

/** The verification terms that the capsule freezes for one task. */
interface VerificationTerms {
  readonly riskTier: string;
  readonly boundaryTouching: boolean;
  readonly baseRef: string;
}

/**
 * The intent arguments for one accepted claim.
 *
 * The tier, the boundary flag and the base come from the capsule, never from the claim. They choose
 * the gates and the start of the diff. The worktree and the branch come from the claim. The claim
 * fields are the completion `result`, as on the `task_complete` path.
 * The function does not read the rationale of the claim, so a recorded choice changes no gate.
 *
 * `capsuleVersion` is the capsule that the batch settles under. The completion leaf refuses a task
 * that a revision names after that capsule, also when a later prepare records a continuation.
 */
function verificationArgsOf(
  claim: SegmentClaim,
  terms: VerificationTerms,
  capsuleVersion: number,
): Record<string, unknown> {
  const { worktreePath, branch } = claim.fields;
  return {
    taskId: claim.taskId,
    worktreePath,
    ...(branch !== undefined ? { branch } : {}),
    riskTier: terms.riskTier,
    boundaryTouching: terms.boundaryTouching,
    baseRef: terms.baseRef,
    result: { ...claim.fields },
    capsuleVersion,
  };
}

/** The coordinate stays internal until the executor binds the original segment input. */
type VerificationCoordinate = NonNullable<NonNullable<ExecuteIntentDeps['verificationInput']>['coordinate']>;

interface CompiledVerification {
  readonly taskId: string;
  readonly operationId: string;
  readonly args: Record<string, unknown>;
  readonly coordinate?: VerificationCoordinate;
}

type CompiledSegments =
  | { readonly ok: true; readonly compiled: readonly CompiledVerification[] }
  | { readonly ok: false; readonly refusal: ToolResult };

/**
 * Compiles the verification segment of each task, in the order of the list, before any segment runs.
 * A claim that does not compile refuses the call, so it leaves no segment of the list run.
 */
function compileSegments(
  taskIds: readonly string[],
  claims: readonly SegmentClaim[],
  verificationTerms: Readonly<Record<string, VerificationTerms>>,
  capsuleVersion: number,
  operationId: string,
  streamId: string,
  execute: ExecuteIntentDeps,
): CompiledSegments {
  const byTask = new Map(claims.map((claim): [string, SegmentClaim] => [claim.taskId, claim]));
  const compiled: CompiledVerification[] = [];
  for (const taskId of taskIds) {
    const claim = byTask.get(taskId);
    const terms = verificationTerms[taskId];
    if (claim === undefined || terms === undefined) continue;
    const args = verificationArgsOf(claim, terms, capsuleVersion);
    const segment = compileIntent(TASK_COMPLETION_INTENT, { streamId }, args, execute);
    if (!segment.ok) {
      return {
        ok: false,
        refusal: invalid(
          `the accepted claim for task ${JSON.stringify(taskId)} cannot be verified: ` + segment.refusal.message,
        ),
      };
    }
    compiled.push({ taskId, operationId: verificationOperationId(operationId, taskId), args });
  }
  return { ok: true, compiled };
}

/** A receipt, on either outcome, as the executor hands one back inside `data`. */
function isIntentReceipt(value: unknown): value is IntentReceipt {
  return (
    isRecord(value) &&
    typeof value.operationId === 'string' &&
    (value.outcome === 'committed' || value.outcome === 'failed') &&
    Array.isArray(value.leaves)
  );
}

/** The event type of the gate rows whose marks become trace qualifiers. */
const GATE_EXECUTED_TYPE = 'gate.executed';

/**
 * The qualifier of one `gate.executed` row, or undefined when the row carries no mark.
 * A skip by the verification policy gives no qualifier, because the capsule terms exclude that gate for the task.
 */
function qualifierOfGateRow(data: unknown): SettlementTraceQualifier | undefined {
  if (!isRecord(data) || typeof data.gateName !== 'string') return undefined;
  const gate = data.gateName;
  const { skip, completeness } = readGateRowMarks(data.details);
  if (skip !== undefined) {
    if (skip.discriminant === SKIPPED_BY_POLICY) return undefined;
    return {
      gate,
      mark: 'skipped',
      ...(skip.discriminant === undefined ? {} : { discriminant: skip.discriminant }),
      ...(skip.reason === undefined ? {} : { reason: skip.reason }),
    };
  }
  if (completeness?.completeness === 'degraded') {
    return { gate, mark: 'degraded', advisorySkips: completeness.advisorySkips };
  }
  return undefined;
}

/** The gate whose runner row names the tree and the commit that the segment scanned. */
const STATIC_ANALYSIS_GATE = 'static-analysis';

/** The head that one static-analysis `gate.executed` row names, or undefined for another row or a row with no head. */
function staticAnalysisHeadOf(data: unknown): string | undefined {
  if (!isRecord(data) || data.gateName !== STATIC_ANALYSIS_GATE || !isRecord(data.details)) return undefined;
  const head = data.details.head;
  return typeof head === 'string' && head.length > 0 ? head : undefined;
}

/** What the gate rows of one segment give its trace: the qualifiers, and the head of its static-analysis row. */
interface SegmentGateReading {
  readonly qualifiers: SettlementTraceQualifier[];
  readonly treeCommit?: string;
}

/**
 * The qualifiers of a segment, in leaf order: one for each `gate.executed` row that the leaves appended and that
 * carries a mark. Each row is read back from the store at the sequence that the receipt names, so a replayed
 * receipt gives the same list. The list is empty when no row carries a mark.
 * The same read gives `treeCommit`, the head of the latest static-analysis row of the segment, when that row names one.
 */
async function traceQualifiersOf(receipt: IntentReceipt, eventStore: EventStore): Promise<SegmentGateReading> {
  const qualifiers: SettlementTraceQualifier[] = [];
  let treeCommit: string | undefined;
  for (const leaf of receipt.leaves) {
    for (const event of leaf.events) {
      if (event.type !== GATE_EXECUTED_TYPE) continue;
      const [row] = await eventStore.query(event.streamId, {
        type: GATE_EXECUTED_TYPE,
        sinceSequence: event.sequence - 1,
        limit: 1,
      });
      if (row === undefined || row.sequence !== event.sequence) continue;
      const qualifier = qualifierOfGateRow(row.data);
      if (qualifier !== undefined) qualifiers.push(qualifier);
      treeCommit = staticAnalysisHeadOf(row.data) ?? treeCommit;
    }
  }
  return { qualifiers, ...(treeCommit === undefined ? {} : { treeCommit }) };
}

/** The trace field that holds the qualifiers, or no field when the list is empty. */
function qualifiersField(
  qualifiers: readonly SettlementTraceQualifier[],
): Pick<SettlementVerificationTrace, 'qualifiers'> {
  const [first, ...rest] = qualifiers;
  return first === undefined ? {} : { qualifiers: [first, ...rest] };
}

/** One trace of the settlement bundle. */
type BundleVerificationTrace = NonNullable<SettlementBundleV1['verification']>[number];

/**
 * The bundle copy of one trace. It takes only the keys of the strict trace schema of the bundle, and it leaves
 * `qualifiers` on the receipt. Thus the stored bundle keeps its shape, and a build without qualifiers reads it.
 * A verified trace takes `treeCommit` from the run of its task. The receipt trace does not carry it.
 */
function bundleTraceOf(trace: SettlementVerificationTrace, run: VerificationRun | undefined): BundleVerificationTrace {
  const treeCommit = trace.outcome === 'verified' && run?.kind === 'ran' ? run.treeCommit : undefined;
  return {
    taskId: trace.taskId,
    outcome: trace.outcome,
    ...(trace.operationId === undefined ? {} : { operationId: trace.operationId }),
    ...(trace.failedLeaf === undefined ? {} : { failedLeaf: trace.failedLeaf }),
    ...(trace.message === undefined ? {} : { message: trace.message }),
    ...(trace.bundleRefs === undefined ? {} : { bundleRefs: [...trace.bundleRefs] }),
    ...(treeCommit === undefined ? {} : { treeCommit }),
    ...(trace.outcome === 'verified' && run?.kind === 'ran' && run.coordinate !== undefined ? { coordinate: run.coordinate } : {}),
  };
}

/**
 * Run the verification of one task through the executor, and read the receipt
 * as an outcome.
 *
 * A committed segment verified the task. A gate verdict that halts the segment
 * names the leaf that stopped it. A halt that is not a gate verdict, and a
 * refusal with no receipt, are not answers about the task. A digest mismatch
 * means that the claim for the task changed after verification.
 */
async function verifyTask(
  compiled: CompiledVerification,
  streamId: string,
  batchLabel: string,
  stateDir: string,
  ctx: DispatchContext,
  execute: ExecuteIntentDeps,
): Promise<VerificationRun> {
  const result = await handleExecuteIntent(
    {
      intent: TASK_COMPLETION_INTENT,
      featureId: streamId,
      args: compiled.args,
      operationId: compiled.operationId,
    },
    stateDir,
    ctx,
    { ...execute, steeringSource: 'capsule' },
  );
  const receipt = result.data;
  if (isIntentReceipt(receipt)) {
    if (receipt.outcome === 'committed') {
      const reading = await traceQualifiersOf(receipt, ctx.eventStore);
      const binding = execute.verificationInput;
      let coordinate: VerificationCoordinate | undefined;
      try {
        if (binding !== undefined) {
          const original = await recoverSegmentInput(compiled.operationId, streamId,
            binding.callerDigest, ctx, execute.bundleStore ?? ctx.eventStore.bundleStore);
          coordinate = TaskVerificationCoordinateSchema.parse(original?.args.coordinate);
        }
      } catch (error) {
        return { kind: 'refused', halted: false, result: refused('SEGMENT_INPUT_REFUSED', error instanceof Error ? error.message : String(error)) };
      }
      if (coordinate !== undefined && reading.treeCommit !== coordinate.observedHeadCommit) {
        return { kind: 'refused', halted: false, result: refused('SEGMENT_INPUT_REFUSED', 'Verified segment head differs from its original coordinate') };
      }
      return {
        kind: 'ran',
        outcome: { kind: 'verified' },
        trace: {
          taskId: compiled.taskId,
          outcome: 'verified',
          operationId: receipt.operationId,
          ...(receipt.bundleRefs !== undefined ? { bundleRefs: receipt.bundleRefs } : {}),
          ...qualifiersField(reading.qualifiers),
        },
        ...(reading.treeCommit === undefined ? {} : { treeCommit: reading.treeCommit }),
        ...(coordinate === undefined ? {} : { coordinate }),
      };
    }
    const failedLeaf = receipt.failedLeaf ?? '<unknown>';
    const message = receipt.failure?.message ?? result.error?.message ?? 'the segment halted';
    if (!haltIsGateVerdict(receipt)) {
      return {
        kind: 'refused',
        halted: true,
        result: refused(
          receipt.failure?.code ?? result.error?.code ?? 'INTENT_SEGMENT_FAILED',
          `the segment of task ${JSON.stringify(compiled.taskId)} of ${batchLabel} halted on ` +
            `'${failedLeaf}', and the halt is not a gate verdict. Nothing was adjudicated. A retry of ` +
            'this batchId gets the recorded halt again, unless the stream then records the task ' +
            'complete. Correct the cause, then settle the claims once under a new batchId. If the same ' +
            `halt comes back, stop and report it to a person. The leaf reported: ${message}`,
        ),
      };
    }
    return {
      kind: 'ran',
      outcome: { kind: 'failed', failedLeaf, message },
      trace: {
        taskId: compiled.taskId,
        outcome: 'failed',
        operationId: receipt.operationId,
        failedLeaf,
        message,
        ...(receipt.bundleRefs !== undefined ? { bundleRefs: receipt.bundleRefs } : {}),
        ...qualifiersField((await traceQualifiersOf(receipt, ctx.eventStore)).qualifiers),
      },
    };
  }
  if (result.error?.code === 'INTENT_REPLAY_DIGEST_MISMATCH') {
    return {
      kind: 'refused',
      halted: false,
      result: refused(
        'OPERATION_DIGEST_MISMATCH',
        `task ${JSON.stringify(compiled.taskId)} of ${batchLabel} was already verified under a ` +
          'different claim. Nothing more was adjudicated. A changed claim is a correction, and goes ' +
          'back under a new batchId.',
      ),
    };
  }
  return {
    kind: 'refused',
    halted: false,
    result: refused(
      result.error?.code ?? 'VERIFICATION_NOT_RUN',
      `task ${JSON.stringify(compiled.taskId)} of ${batchLabel} could not be verified: ` +
        `${result.error?.message ?? 'the executor returned no receipt'}`,
    ),
  };
}

/**
 * The unresolved tasks of a verdict as the receipt names them, in the order of the verdict.
 * An entry takes the halted leaf and the operation id from the verification trace of its task.
 * A task with no segment has neither.
 */
function unresolvedOnReceipt(
  unresolved: readonly UnresolvedTask[],
  traces: readonly SettlementVerificationTrace[],
): SettlementUnresolvedTask[] {
  const traceOf = new Map(traces.map((trace): [string, SettlementVerificationTrace] => [trace.taskId, trace]));
  return unresolved.map(({ taskId, cause }) => {
    const trace = traceOf.get(taskId);
    return {
      taskId,
      cause,
      ...(trace?.failedLeaf !== undefined ? { failedLeaf: trace.failedLeaf } : {}),
      ...(trace?.operationId !== undefined ? { operationId: trace.operationId } : {}),
    };
  });
}

/**
 * The refusal of a submitted batch that carries no claim. The message names the next call for each
 * state, and what a claim carries. A claim with a task id alone is rejected when the result shape
 * of its task requires a field. When every required task is complete, a claim with the result
 * fields of one of them comes back `already-complete`. A held batch gets its decisions with no
 * claim. The handler checks after the replay lookup, so a batch with no claim that an earlier build
 * recorded still returns its verdict.
 */
function claimlessBatch(batchLabel: string): ToolResult {
  return invalid(
    `${batchLabel} carries no claim, and a submitted batch carries at least one. A claim carries ` +
      'the result fields of its task, or a status and a reason. Claim each required task that is ' +
      'not complete. When every required task is complete, claim one of them with its result ' +
      'fields: settlement runs no gate again for a complete task and returns it as ' +
      '`already-complete`. To decide a held batch, send `decisions` only.',
  );
}

/**
 * Claims as the request carries them, refused as a whole if any entry is malformed.
 * The claim codec reads each entry into the normal form that the request digest and the bundle hold.
 */
function readClaims(raw: unknown): SettlementClaim[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    return 'claims must be an array of { taskId, fields, evidence, rationale? } or { taskId, status, reason }';
  }
  const claims: SettlementClaim[] = [];
  for (const [i, entry] of raw.entries()) {
    const claim = claimOfRequest(entry, `claims[${i}]`);
    if (typeof claim === 'string') return claim;
    claims.push(claim);
  }
  return claims;
}

/** The affected task ids of one deviation as the request carries them, or the reason for the refusal. */
function readAffectedTasks(raw: unknown, at: string): string[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return `${at} must be an array of task ids`;
  if (raw.length > MAX_AFFECTED_TASKS_PER_DEVIATION) {
    return `${at} names ${raw.length} tasks, and a deviation names at most ${MAX_AFFECTED_TASKS_PER_DEVIATION}`;
  }
  const taskIds: string[] = [];
  for (const [j, taskId] of raw.entries()) {
    if (typeof taskId !== 'string' || taskId.length === 0) return `${at}[${j}] must be a task id`;
    taskIds.push(taskId);
  }
  return taskIds;
}

/**
 * Deviations as the request carries them, refused as a whole if any is malformed. The request is
 * bounded here as in the registered schema. Each deviation is read into its normal form, and
 * identical deviations of one batch are one deviation.
 */
function readDeviations(raw: unknown): ProposedDeviation[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    return 'deviations must be an array of { deviationKind, statement, affectedTasks?, proposedChange? }';
  }
  if (raw.length > MAX_DEVIATIONS_PER_BATCH) {
    return `deviations carries ${raw.length} entries, and a batch carries at most ${MAX_DEVIATIONS_PER_BATCH}`;
  }
  const deviations: ProposedDeviation[] = [];
  const read = new Set<string>();
  for (const [i, entry] of raw.entries()) {
    if (!isRecord(entry)) return `deviations[${i}] must be an object`;
    const deviationKind = readString(entry, 'deviationKind');
    const statement = readString(entry, 'statement');
    if (deviationKind === undefined || statement === undefined) {
      return `deviations[${i}] requires both deviationKind and statement`;
    }
    const affectedTasks = readAffectedTasks(entry.affectedTasks, `deviations[${i}].affectedTasks`);
    if (typeof affectedTasks === 'string') return affectedTasks;
    const proposedChange = entry.proposedChange;
    if (proposedChange !== undefined && (typeof proposedChange !== 'string' || proposedChange.length === 0)) {
      return `deviations[${i}].proposedChange must be text that is not empty`;
    }
    const deviation = normalDeviation(deviationKind, statement, affectedTasks, proposedChange);
    const content = canonicalJson(deviation);
    if (read.has(content)) continue;
    read.add(content);
    deviations.push(deviation);
  }
  return deviations;
}

/** Decisions as the request carries them, refused as a whole if any is malformed. */
function readDecisions(raw: unknown): SettlementDecision[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return 'decisions must be an array of { deviationId, decision, actor, rationale }';
  const decisions: SettlementDecision[] = [];
  const named = new Set<string>();
  for (const [i, entry] of raw.entries()) {
    if (!isRecord(entry)) return `decisions[${i}] must be an object`;
    const deviationId = readString(entry, 'deviationId');
    const actor = readString(entry, 'actor');
    const rationale = readString(entry, 'rationale');
    const decision = entry.decision;
    if (deviationId === undefined || actor === undefined || rationale === undefined) {
      return `decisions[${i}] requires deviationId, actor and rationale`;
    }
    if (decision !== 'accepted' && decision !== 'rejected') {
      return `decisions[${i}].decision must be 'accepted' or 'rejected'`;
    }
    if (named.has(deviationId)) return `decisions[${i}] decides ${JSON.stringify(deviationId)} a second time`;
    named.add(deviationId);
    decisions.push({ deviationId, decision, actor, rationale });
  }
  return decisions;
}

/**
 * Observes the claimed worktree of each completed claim, once per call and before the first attempt.
 * The observer is the seam of the dispatch context. The default is the constrained claimed-tree observation, with the immutable policy
 * for a compiler that pins immutable trees. It gets the repository of the scope, so it reads no listing in a tree of another repository.
 *
 * A claim is observed when the capsule pins a scope, its task terms hold a base commit, and its fields hold a `worktreePath` text.
 * A claim with no such path is neither observed nor judged, so the compile of its segment refuses it as before.
 * The observations are not stream reads, so the commit judges the claims again with the same observations.
 */
async function observeClaimedTrees(
  ctx: DispatchContext,
  capsule: ExarchosCapsuleV1,
  claims: readonly SettlementClaim[],
): Promise<ReadonlyMap<string, ClaimedTree>> {
  const observed = new Map<string, ClaimedTree>();
  const { scope } = capsule.settlementContract;
  if (scope === undefined) return observed;
  const terms = capsule.settlementContract.taskVerification ?? {};
  const policy = compilerPolicy(capsule.provenance.compilerVersion).immutable ? 'immutable' : 'mutable';
  const observe = ctx.treeObserver ?? ((dir: string, base: string, repository?: string) =>
    observeConstrainedClaimedTree(dir, base, repository, policy));
  for (const claim of claims) {
    const { worktreePath, branch } = claim.fields;
    const baseCommit = terms[claim.taskId]?.baseCommit;
    if (claim.status !== undefined || observed.has(claim.taskId) || baseCommit === undefined) continue;
    if (typeof worktreePath !== 'string' || worktreePath.length === 0) continue;
    observed.set(claim.taskId, {
      path: canonicalPath(worktreePath),
      ...(typeof branch === 'string' ? { branch } : {}),
      observed: await observe(worktreePath, baseCommit, scope.repository),
    });
  }
  return observed;
}

/** What the fold of the stream reads for one batch: the sequence of the capsule pin and the cited evidence. */
interface SettlementReads {
  readonly pinnedSequence: number;
  readonly cited: readonly SettlementEvidence[];
}

/**
 * What one call reads at the checkout that the capsule pins: the digest of its config files. A digest that matches the pinned
 * digest gives the context of the segments, which carries the config of the checkout and the pinned profile. A digest that differs refuses.
 */
type CheckoutReading =
  | { readonly kind: 'pinned'; readonly ctx: DispatchContext }
  | { readonly kind: 'changed'; readonly checkout: string; readonly digest: string; readonly pinned: string };

/**
 * What one settle call keeps over its attempts. `runs` holds the run of each segment that the call
 * made or replayed, so no attempt runs a segment twice. `inputs` gains the blob checks of each attempt.
 * `checkout` holds the reading of the pinned checkout once the call made it, so the call computes the config digest once.
 */
interface SettlementCall {
  readonly ctx: DispatchContext;
  readonly stateDir: string;
  readonly deps: SettleDeps;
  readonly streamId: string;
  readonly identity: SettledCapsuleIdentity;
  /** The workflow type of the prepared record. The gates of a phase move resolve for it. */
  readonly workflowType: string;
  /** The definition that the capsule pins. The commit decides the phase move under it. */
  readonly pinnedDefinition: WorkflowDefinitionV1;
  readonly namedAuthority: PreparedAuthority;
  latestAuthority: PreparedAuthority;
  readonly operationId: string;
  readonly requestDigest: string;
  readonly batchLabel: string;
  readonly decisions: readonly SettlementDecision[];
  readonly verificationTerms: Readonly<Record<string, VerificationTerms>>;
  readonly reads: SettlementReads;
  readonly runs: Map<string, VerificationRun>;
  readonly recoveredInputs: Map<string, Record<string, unknown>>;
  /** Exact proof closures selected for this call, retained for transaction fencing. */
  readonly standingProofs: Map<string, StandingProof>;
  readonly heldOrigin?: HeldOriginFence;
  inputs: SettlementInputs;
  checkout?: CheckoutReading;
  /** The integration record of the attempt that the commit writes into the bundle. The integration gate sets it. */
  integration?: IntegrationRecord | undefined;
  /** True after the integration ref moved once in this call. A second move refuses, so the call never loops without bound. */
  integrationMoved?: boolean;
}

/** The integration record of one settlement bundle. */
type IntegrationRecord = NonNullable<SettlementBundleV1['integration']>;

/** Compiles the segments of the tasks from the claims of the call, so each segment gets the same arguments on each run. */
function compileFor(call: SettlementCall, taskIds: readonly string[]): CompiledSegments {
  const result = compileSegments(
    taskIds,
    call.inputs.claims,
    call.verificationTerms,
    call.identity.capsuleVersion,
    call.operationId,
    call.streamId,
    call.deps.execute,
  );
  return result.ok ? { ok: true, compiled: result.compiled.map(task => ({ ...task, args: call.recoveredInputs.get(task.taskId) ?? task.args })) } : result;
}

/** Builds fresh coordinates from pinned terms, captured heads and authenticated direct blockers. */
async function coordinateFor(call: SettlementCall, task: CompiledVerification): Promise<VerificationCoordinate> {
  const capsule = call.namedAuthority.capsule;
  const terms = capsule.settlementContract.taskVerification?.[task.taskId];
  const scope = capsule.settlementContract.scope;
  const claimed = call.inputs.observations?.get(task.taskId);
  const tree = claimed?.observed;
  if (scope === undefined || terms?.baseCommit === undefined || claimed === undefined || tree?.kind !== 'tree'
    || tree.head === undefined || tree.repository !== scope.repository || tree.dirtyPaths.length !== 0) {
    throw new Error(`Task ${task.taskId} needs an observable clean checkout in the pinned repository`);
  }
  const breach = worktreeBreach(claimed.path, claimed.branch, tree, { scope, baseRef: terms.baseRef, baseCommit: terms.baseCommit });
  if (breach !== undefined) throw new Error(`Task ${task.taskId} is out of scope: ${breach.detail}`);
  const blockers = capsule.graph.dependencies.filter(edge => edge.to === task.taskId).map(edge => edge.from);
  const result = task.args.result;
  const fork = blockers.length === 0 ? terms.baseCommit : isRecord(result) ? result.forkCommit : undefined;
  if (typeof fork !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(fork)) {
    throw new Error(`Task ${task.taskId} requires a canonical full forkCommit`);
  }
  const resolved = await GIT_SCOPE.commitOf(claimed.path, fork);
  if (resolved.kind !== 'commit' || resolved.commit !== fork) throw new Error(`Task ${task.taskId} forkCommit is not an exact commit`);
  const requireAncestor = async (ancestor: string, descendant: string) => {
    const relation = await GIT_SCOPE.isAncestor(claimed.path, ancestor, descendant);
    if (relation.kind !== 'ancestor') throw new Error(`Task ${task.taskId} requires ancestry ${ancestor} <= ${descendant}`);
  };
  await requireAncestor(terms.baseCommit, fork);
  await requireAncestor(fork, tree.head);
  const rows = await call.ctx.eventStore.query(call.streamId);
  const backend = call.ctx.eventStore.getAppender().ensureSqliteBackendSync();
  const references: VerificationCoordinate['blockers'] = [];
  for (const taskId of blockers) {
    const submitted = call.inputs.claims.find(claim => claim.taskId === taskId);
    const predecessor = call.runs.get(taskId);
    if (submitted !== undefined && (submitted.status !== undefined
      || (predecessor !== undefined && (predecessor.kind !== 'ran' || predecessor.outcome.kind !== 'verified')))) {
      throw new Error(`Task ${task.taskId} is blocked by submitted unsuccessful task ${taskId}`);
    }
    const sameOperation = backend.lookupOperationClaim(verificationOperationId(call.operationId, taskId)) !== undefined;
    if (submitted !== undefined && !sameOperation && !call.inputs.acceptedStanding?.has(taskId)) {
      throw new Error(`Task ${task.taskId} awaits committed submitted blocker ${taskId}`);
    }
    const standing = await resolveTaskStanding({ streamId: call.streamId, taskId, rows,
      bundles: call.deps.execute.bundleStore ?? call.ctx.eventStore.bundleStore,
      lookupClaim: id => backend.lookupOperationClaim(id),
      ...(sameOperation ? { provisional: { outerOperationId: call.operationId, capsule: call.identity } } : {}) });
    if ((standing.kind !== 'accepted' && standing.kind !== 'provisional') || standing.proof.reference === undefined) {
      throw new Error(`Task ${task.taskId} lacks eligible standing for blocker ${taskId}`);
    }
    await requireAncestor(standing.proof.headCommit, fork);
    call.standingProofs.set(standing.proof.segmentOperationId, standing.proof);
    references.push(standing.proof.reference);
  }
  return { protocolVersion: '1', taskId: task.taskId, capsule: capsule.identity, repository: scope.repository,
    rootBaseCommit: terms.baseCommit, diffBaseCommit: fork, observedHeadCommit: tree.head, blockers: references };
}

/**
 * Runs the compiled segments in their order, and puts the run of each one in the map of the call.
 * A refused run that did not halt is not an answer about its task, so it is the refusal of the call.
 * `ctx` is the context of the segments. An attempt passes the context with the config of the pinned checkout and the pinned profile.
 */
async function runCompiled(
  call: SettlementCall,
  compiled: readonly CompiledVerification[],
  ctx: DispatchContext = call.ctx,
  replayOnly = false,
): Promise<ToolResult | undefined> {
  const immutable = compilerPolicy(call.namedAuthority.capsule.provenance.compilerVersion).immutable;
  const graph = call.inputs.capsule.graph;
  const byId = new Map(compiled.map(task => [task.taskId, task]));
  const ready = immutable ? taskGraphOrder(graph.tasks.map(task => task.taskId), graph.dependencies)
    .flatMap(taskId => { const task = byId.get(taskId); return task === undefined ? [] : [task]; }) : compiled;
  let coordinateRefusal: ToolResult | undefined;
  let attempted = 0;
  for (const original of ready) {
    let task = original;
    if (immutable && !replayOnly && !call.recoveredInputs.has(task.taskId)) {
      try { task = { ...task, coordinate: await coordinateFor(call, task) }; }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        coordinateRefusal ??= refused('TASK_COORDINATE_REFUSED', message);
        call.runs.set(task.taskId, { kind: 'ran', outcome: { kind: 'failed', failedLeaf: 'dependency-coordinate', message },
          trace: { taskId: task.taskId, outcome: 'failed', failedLeaf: 'dependency-coordinate', message } });
        continue;
      }
    }
    const execute = compilerPolicy(call.namedAuthority.capsule.provenance.compilerVersion).immutable
      ? { ...call.deps.execute, verificationInput: { authority: call.namedAuthority, outerOperationId: call.operationId,
        callerDigest: call.requestDigest, batchId: call.identity.batchId, round: call.inputs.round, replayOnly, ...(task.coordinate === undefined ? {} : { coordinate: task.coordinate }) } } : call.deps.execute;
    attempted += 1;
    const run = await verifyTask(task, call.streamId, call.batchLabel, call.stateDir, ctx, execute);
    if (run.kind === 'refused' && !run.halted) return run.result;
    call.runs.set(task.taskId, run);
  }
  const actualRun = [...call.runs.values()].some(run => run.kind === 'ran' && run.trace.operationId !== undefined);
  const reportedFailure = call.inputs.claims.some(claim => claim.status !== undefined);
  return attempted === 0 && !actualRun && !reportedFailure && coordinateRefusal !== undefined ? coordinateRefusal : undefined;
}

/** The outcome of the three checks before the segments of an attempt: the context of the segments, or the refusal. */
type SegmentContext =
  | { readonly ok: true; readonly ctx: DispatchContext }
  | { readonly ok: false; readonly refusal: ToolResult };

/**
 * The refusal when the capsule lacks a term that the segments of an attempt need. `head` says what the capsule lacks.
 * `prepareRoute` is the route through a new prepare. A submission names that route.
 * A decision round also names a rejection, because a held batch stays on its capsule version.
 */
function missingTermRefusal(call: SettlementCall, head: string, prepareRoute: string): ToolResult {
  if (call.inputs.round !== DECISION_ROUND) {
    return refused('CAPSULE_UNRESOLVED', `${head} To continue, ${prepareRoute}, then claim the tasks in a new batch.`);
  }
  return refused(
    'CAPSULE_UNRESOLVED',
    `${head} A decision that accepts needs those segments, and a held batch stays on capsule ` +
      `v${call.identity.capsuleVersion}. There are two routes. Decide by rejecting, which runs no segment. ` +
      `Or ${prepareRoute}, then claim the tasks in a new batch.`,
  );
}

/**
 * The refusal when the capsule pins no scope for the segments that an attempt needs.
 * The capsule pins no scope, or the terms of a task of those segments hold no base commit. The observation skips such a task.
 */
function unscopedCapsule(call: SettlementCall, taskIds: readonly string[]): ToolResult {
  const { capsuleVersion } = call.identity;
  const what =
    call.inputs.capsule.settlementContract.scope === undefined
      ? `capsule v${capsuleVersion} pins no repository scope`
      : `capsule v${capsuleVersion} pins no base commit for ${namedTasks(taskIds)}`;
  return missingTermRefusal(
    call,
    `${what}, so settle cannot check the claimed worktrees of ${call.batchLabel} or run their segments under the ` +
      'config of the checkout. Nothing was adjudicated or recorded.',
    'prepare again under a compiler that pins the scope',
  );
}

/**
 * The refusal when the capsule pins no verification profile for the segments that an attempt needs.
 * A capsule of an earlier compiler holds no profile, and only prepare compiles one. So each route ends at a capsule of this build.
 */
function unprofiledCapsule(call: SettlementCall, taskIds: readonly string[]): ToolResult {
  return missingTermRefusal(
    call,
    `capsule v${call.identity.capsuleVersion} pins no verification profile, so settle cannot run the segments of ` +
      `${namedTasks(taskIds)} of ${call.batchLabel} under the terms of the capsule. Nothing was adjudicated or recorded.`,
    'prepare again with this build, whose compiler pins the profile',
  );
}

/**
 * The refusal when the config files of the pinned checkout changed after prepare read them. No segment runs under a config that the capsule does not pin.
 * A submission names a new prepare. On a decision round a new prepare does not help, because a held batch stays on its capsule version.
 * So the text names two other routes: put the config back and decide again, or reject and propose the deviation again under the next capsule.
 */
function changedConfig(call: SettlementCall, reading: Extract<CheckoutReading, { readonly kind: 'changed' }>): ToolResult {
  const { capsuleVersion } = call.identity;
  const head =
    `the config files of the checkout '${reading.checkout}' changed after prepare compiled capsule v${capsuleVersion}: ` +
    `their digest is ${reading.digest}, and the capsule pins ${reading.pinned}. No segment runs under a config that the ` +
    `capsule does not pin, so nothing of ${call.batchLabel} was adjudicated or recorded.`;
  if (call.inputs.round !== DECISION_ROUND) {
    return refused(
      'CAPSULE_UNRESOLVED',
      `${head} To continue, prepare again with repoRoot '${reading.checkout}', then claim the tasks in a new batch ` +
        'under the new capsule version.',
    );
  }
  return refused(
    'CAPSULE_UNRESOLVED',
    `${head} A new prepare does not help, because a held batch stays on capsule v${capsuleVersion}. There are two ` +
      `routes. Put the config files of '${reading.checkout}' (.exarchos.yml and .exarchos.yaml) back to the bytes ` +
      'that prepare read, then send the same decision again. Or decide by rejecting, then prepare again and propose ' +
      'the deviation again in a new batch under the next capsule.',
  );
}

/**
 * Caches the checkout read for task segments. Critic verification refreshes it after the integration suite.
 * A digest that matches gives the context of the segments, with the config of the checkout in place of the config of the server.
 * That context also holds the pinned profile. The profile stays out of the segment arguments, so the request digest of a segment does not cover it.
 */
async function readCheckout(
  call: SettlementCall, scope: CapsuleScope, profile: VerificationProfile, refresh = false,
): Promise<CheckoutReading> {
  if (!refresh && call.checkout !== undefined) return call.checkout;
  const digest = await configDigestAt(scope.checkout);
  const reading: CheckoutReading =
    digest === scope.configDigest
      ? {
          kind: 'pinned',
          ctx: {
            ...call.ctx,
            projectConfig: checkoutProjectConfig(scope.checkout),
            verificationProfile: { capsuleVersion: call.identity.capsuleVersion, profile },
          },
        }
      : { kind: 'changed', checkout: scope.checkout, digest, pinned: scope.configDigest };
  call.checkout = reading;
  return reading;
}

/**
 * The three checks before the segments of an attempt, in order. An unscoped capsule refuses, then a capsule with no profile, then a changed config.
 * Each refusal comes before any segment runs, so it records nothing. A decision that rejects needs no segment, so no check runs for it.
 */
async function segmentContextOf(call: SettlementCall, taskIds: readonly string[]): Promise<SegmentContext> {
  const { scope, taskVerification, verificationProfile } = call.inputs.capsule.settlementContract;
  const unbased = taskIds.filter((taskId) => taskVerification?.[taskId]?.baseCommit === undefined);
  if (scope === undefined || unbased.length > 0) {
    return { ok: false, refusal: unscopedCapsule(call, scope === undefined ? taskIds : unbased) };
  }
  if (verificationProfile === undefined) return { ok: false, refusal: unprofiledCapsule(call, taskIds) };
  const reading = await readCheckout(call, scope, verificationProfile);
  return reading.kind === 'pinned' ? { ok: true, ctx: reading.ctx } : { ok: false, refusal: changedConfig(call, reading) };
}

/**
 * Replays the segments that an earlier call of this batch committed, before the first attempt.
 * The segment claim of a completed claim shows its segment, whatever row the stream stores as the
 * completion of the task. The executor returns the recorded receipt and runs no gate. Thus the trace
 * keeps the segment operation, and a replayed halt follows the rules of a run. The replay runs in
 * task-id order, as a new call does, so the trace order is the same.
 */
async function replayCommittedSegments(call: SettlementCall): Promise<ToolResult | undefined> {
  const backend = call.ctx.eventStore.getAppender().ensureSqliteBackendSync();
  const completed = new Set(
    call.inputs.claims.filter((claim) => claim.status === undefined).map((claim) => claim.taskId),
  );
  let committed: string[];
  try {
    committed = [...completed]
    .filter((taskId) => backend.lookupOperationClaim(verificationOperationId(call.operationId, taskId)) !== undefined
      || (compilerPolicy(call.namedAuthority.capsule.provenance.compilerVersion).immutable
        && backend.lookupSegmentInput(verificationOperationId(call.operationId, taskId)) !== undefined))
    .sort();
  } catch (error) {
    if (!compilerPolicy(call.namedAuthority.capsule.provenance.compilerVersion).immutable) throw error;
    return refused('SEGMENT_INPUT_REFUSED', error instanceof Error ? error.message : String(error));
  }
  if (committed.length === 0) return undefined;
  if (compilerPolicy(call.namedAuthority.capsule.provenance.compilerVersion).immutable) {
    const recovered: CompiledVerification[] = [];
    try {
      for (const taskId of committed) {
        const operationId = verificationOperationId(call.operationId, taskId);
        const input = await recoverSegmentInput(operationId, call.streamId, call.requestDigest, call.ctx,
          call.deps.execute.bundleStore ?? call.ctx.eventStore.bundleStore);
        if (input === undefined) throw new Error('Committed segment lacks its required immutable input');
        const claim = call.inputs.claims.find(claim => claim.taskId === taskId);
        if (claim === undefined || canonicalJson(claim.fields) !== canonicalJson(input.args.result)) throw new Error('Recovered input differs from caller fields');
        if (backend.lookupOperationClaim(operationId) !== undefined) recovered.push({ taskId, operationId, args: input.args });
        else call.recoveredInputs.set(taskId, input.args);
      }
    } catch (error) { return refused('SEGMENT_INPUT_REFUSED', error instanceof Error ? error.message : String(error)); }
    return runCompiled(call, recovered, call.ctx, true);
  }
  const segments = compileFor(call, committed);
  if (!segments.ok) return segments.refusal;
  return runCompiled(call, segments.compiled);
}

/** One read of the whole stream, after the event migration, and the judgement of the batch from it. */
interface JudgedRead {
  readonly rows: readonly { readonly type: string; readonly data?: unknown }[];
  readonly judgement: SettlementJudgement;
}

/** Resolves accepted custody before judgement. Compatibility completion rows confer no standing. */
async function acceptedStandingFor(call: SettlementCall, rows: readonly WorkflowEvent[]): Promise<void> {
  if (!compilerPolicy(call.inputs.capsule.provenance.compilerVersion).immutable) return;
  const backend = call.ctx.eventStore.getAppender().ensureSqliteBackendSync();
  call.standingProofs.clear();
  const accepted = new Map<string, StandingProof>();
  const tasks = new Set([...call.inputs.capsule.graph.tasks, ...call.latestAuthority.capsule.graph.tasks].map(task => task.taskId));
  for (const taskId of tasks) {
    const task = { taskId };
    const run = call.runs.get(task.taskId);
    if (run !== undefined && (run.kind !== 'ran' || run.outcome.kind !== 'verified')) continue;
    if (run === undefined && call.recoveredInputs.has(task.taskId)) continue;
    let standing = await resolveTaskStanding({ streamId: call.streamId, taskId: task.taskId, rows,
      bundles: call.deps.execute.bundleStore ?? call.ctx.eventStore.bundleStore,
      lookupClaim: id => backend.lookupOperationClaim(id),
      ...(run === undefined ? {} : { provisional: { outerOperationId: call.operationId, capsule: call.identity } }) });
    if (run === undefined && standing.kind !== 'accepted' && standing.kind !== 'corrupt'
      && backend.lookupOperationClaim(verificationOperationId(call.operationId, taskId)) !== undefined) {
      standing = await resolveTaskStanding({ streamId: call.streamId, taskId: task.taskId, rows,
        bundles: call.deps.execute.bundleStore ?? call.ctx.eventStore.bundleStore,
        lookupClaim: id => backend.lookupOperationClaim(id),
        provisional: { outerOperationId: call.operationId, capsule: call.identity } });
    }
    if (standing.kind === 'corrupt') throw new SettlementStandingCorrupt(standing.message);
    if (run !== undefined) {
      if (standing.kind !== 'provisional' || standing.proof.segmentOperationId !== run.trace.operationId
        || canonicalJson(standing.proof.coordinate) !== canonicalJson(run.coordinate)) {
        call.runs.set(task.taskId, { kind: 'refused', halted: false,
          result: refused('SEGMENT_INPUT_REFUSED', `Task ${task.taskId} has no authenticated committed standing`) });
      } else call.standingProofs.set(standing.proof.segmentOperationId, standing.proof);
    } else if (standing.kind === 'accepted') {
      accepted.set(task.taskId, standing.proof);
      call.standingProofs.set(standing.proof.segmentOperationId, standing.proof);
    } else if (standing.kind === 'provisional') {
      call.standingProofs.set(standing.proof.segmentOperationId, standing.proof);
    }
  }
  const selected = new Map([...call.standingProofs.values()].map(proof => [proof.taskId, proof]));
  const current = currentStandingProofs(selected);
  for (const [taskId, proof] of selected) {
    if (current.has(taskId)) continue;
    call.standingProofs.delete(proof.segmentOperationId); accepted.delete(taskId);
    const run = call.runs.get(taskId);
    if (run?.kind === 'ran' && run.outcome.kind === 'verified') call.runs.set(taskId, { kind: 'refused', halted: false,
      result: refused('SEGMENT_INPUT_REFUSED', `Task ${taskId} retains a blocker proof that is no longer current`) });
  }
  call.inputs = { ...call.inputs, acceptedStanding: accepted };
}

/**
 * Reads the whole stream and judges the batch from its facts. When the judgement names a cited record
 * with no blob check, the call checks the record, keeps the check, and judges again.
 */
async function readAndJudge(call: SettlementCall): Promise<JudgedRead> {
  const rows = await call.ctx.eventStore.query(call.streamId);
  await acceptedStandingFor(call, rows);
  const facts = settlementFactsOf(rows, call.reads);
  const judgement = judgeSettlement(call.inputs, facts, call.runs);
  if (judgement.needsEvidenceCheck.length === 0) return { rows, judgement };
  call.inputs = {
    ...call.inputs,
    evidenceChecks: await checkedEvidence(call.stateDir, judgement.needsEvidenceCheck, call.inputs.evidenceChecks),
  };
  return { rows, judgement: judgeSettlement(call.inputs, facts, call.runs) };
}

/**
 * Levels the state document for the tasks that a judgement settles as already complete. Each task is
 * levelled once in an attempt, and a task whose segment halted gets its own message. It returns the
 * refusal when the document cannot follow the facts.
 */
async function levelSettledComplete(
  call: SettlementCall,
  alreadyComplete: readonly string[],
  levelled: Set<string>,
  warnings: string[],
): Promise<ToolResult | undefined> {
  const next = alreadyComplete.filter((taskId) => !levelled.has(taskId));
  for (const taskId of next) levelled.add(taskId);
  const halted = next.filter((taskId) => call.runs.has(taskId));
  const haltedRefusal = await levelCompleteTasks(
    call.stateDir,
    call.streamId,
    halted,
    `the stream records ${namedTasks(halted)} complete for ${call.batchLabel} after the segment of each one halted`,
    warnings,
  );
  if (haltedRefusal !== undefined) return haltedRefusal;
  const unrun = next.filter((taskId) => !call.runs.has(taskId));
  return levelCompleteTasks(
    call.stateDir,
    call.streamId,
    unrun,
    `the stream already records ${namedTasks(unrun)} complete for ${call.batchLabel}`,
    warnings,
  );
}

/**
 * One attempt of a settle call. It reads the stream and judges the batch. While the judgement verifies
 * and names a segment that the call did not run, the attempt runs that segment, then reads and judges
 * again. Each pass puts at least one task in the run map, so the loop ends.
 * Before it compiles the segments, the attempt refuses an unscoped capsule, a capsule with no profile and a changed config.
 * The segments run under the config of the checkout and the pinned profile.
 *
 * A judgement that does not verify decides the record, also when a leaf refused a run. Before that record,
 * the attempt levels the state document for each task that the judgement settles as already complete.
 * A judgement that verifies fails the call on a refused run. On each path, a document that cannot follow
 * the facts gives the same refusal, and no verdict is recorded. The commit throws `SettlementReadsChanged`
 * when the rows of its write transaction give another judgement.
 */
async function settleAttempt(call: SettlementCall): Promise<ToolResult> {
  const warnings: string[] = [];
  const levelled = new Set<string>();
  call.inputs = withoutIntegrationFailure(call.inputs);
  call.integration = undefined;
  const first = await readAndJudge(call);
  if (first.judgement.revising.length > 0) checkRevisionRowsFold(first.rows);
  let judgement = first.judgement;
  while (judgement.verifies) {
    const scoped = judgement.needsSegment.length === 0 ? undefined : await segmentContextOf(call, judgement.needsSegment);
    if (scoped !== undefined && !scoped.ok) return scoped.refusal;
    const segments = compileFor(call, judgement.needsSegment);
    if (!segments.ok) return segments.refusal;
    const levelRefusal = await levelSettledComplete(call, judgement.alreadyComplete, levelled, warnings);
    if (levelRefusal !== undefined) return levelRefusal;
    if (segments.compiled.length === 0) break;
    const runRefusal = await runCompiled(call, segments.compiled, scoped?.ctx);
    if (runRefusal !== undefined) return runRefusal;
    judgement = (await readAndJudge(call)).judgement;
  }
  if (judgement.verifies && judgement.refusal !== undefined) return judgement.refusal;
  if (!judgement.verifies) {
    const levelRefusal = await levelSettledComplete(call, judgement.alreadyComplete, levelled, warnings);
    if (levelRefusal !== undefined) return levelRefusal;
  }
  const gatedCapsule = call.namedAuthority.capsule;
  const laterStages = compilerPolicy(gatedCapsule.provenance.compilerVersion).workflowStages
    && gatedCapsule.graph.tasks.length > 0 && call.inputs.documents !== undefined;
  if (compilerPolicy(gatedCapsule.provenance.compilerVersion).integration && gatedCapsule.settlementContract.integration !== undefined
    && judgement.verifies && (judgement.verdict.acceptedTasks.length > 0 || call.inputs.critic !== undefined || laterStages)) {
    const gated = await integrationGate(call, judgement);
    if (gated.kind === 'refused') return gated.result;
    judgement = gated.judgement;
  }
  return commitJudgement(call, judgement, warnings);
}

/** The inputs with no integration failure and no observed tip, so each attempt of a call judges its own integration tip. */
function withoutIntegrationFailure(inputs: SettlementInputs): SettlementInputs {
  if (inputs.integrationFailure === undefined && inputs.integrationObserved === undefined && inputs.criticSegment === undefined) return inputs;
  const { integrationFailure: _failure, integrationObserved: _observed, criticSegment: _segment, ...rest } = inputs;
  return rest;
}

/**
 * The refusal of a compiler 8-vcs settlement whose capsule lacks its integration ref, scope or profile, or whose integration checkout is wrong.
 * It comes after the terminal replay and before any claim, segment or record.
 * The integration checkout is the checkout of the capsule scope. It must be registered on the integration ref, or the settlement refuses.
 * The suite runs in the local executor, so no connector and no operator identity take part.
 */
async function integrationPrecheck(capsule: ExarchosCapsuleV1): Promise<ToolResult | undefined> {
  const policy = compilerPolicy(capsule.provenance.compilerVersion);
  if (!policy.integration || (policy.workflowStages && capsule.graph.tasks.length === 0)) return undefined;
  const { integration, scope, verificationProfile } = capsule.settlementContract;
  if (integration === undefined || scope === undefined || verificationProfile === undefined) {
    return integrationRefusal('The compiler 8-vcs capsule lacks its integration ref, scope or profile. Nothing was recorded.');
  }
  const gitPath = processObservationalGitPath();
  if (gitPath === undefined) return integrationRefusal('No usable Git executable observes the integration checkout. Nothing was recorded.');
  const observed = await observeIntegration(gitPath, scope, integration.ref, []);
  if (observed.kind === 'refused') {
    return integrationRefusal(`The integration checkout of the capsule scope does not hold ${integration.ref}: ${observed.reason}. Nothing was recorded.`);
  }
  return undefined;
}

/**
 * The sorted unique heads that the integration tip must contain: each accepted-standing task of the capsule graph and each task that this judgement accepts.
 * It returns undefined when an accepted task has no exact head, so the gate fails closed.
 */
function integrationHeads(call: SettlementCall, judgement: SettlementJudgement): string[] | undefined {
  const graph = new Set(call.inputs.capsule.graph.tasks.map(task => task.taskId));
  const heads = new Set<string>();
  for (const [taskId, proof] of call.inputs.acceptedStanding ?? []) if (graph.has(taskId)) heads.add(proof.headCommit);
  for (const taskId of judgement.verdict.acceptedTasks) {
    const run = call.runs.get(taskId);
    const head = run?.kind === 'ran' && run.outcome.kind === 'verified'
      ? run.coordinate?.observedHeadCommit : call.inputs.acceptedStanding?.get(taskId)?.headCommit;
    if (head === undefined) return undefined;
    heads.add(head);
  }
  return [...heads].sort();
}

/** The outcome of the integration gate: the refusal of the call, or the judgement with the integration result of the captured tip. */
type IntegrationGate =
  | { readonly kind: 'refused'; readonly result: ToolResult }
  | { readonly kind: 'judged'; readonly judgement: SettlementJudgement };

async function observeBatchDocuments(
  capsule: ExarchosCapsuleV1, documents: readonly DocumentClaim[], gitPath: string | undefined, integrationTip?: string,
): Promise<ReadonlyMap<string, DocumentObservation>> {
  const { scope, integration, taskVerification } = capsule.settlementContract;
  return observeDocumentTrees(gitPath, scope, documents, {
    ...(integration === undefined ? {} : { integrationRef: integration.ref }),
    ...(integrationTip === undefined ? {} : { integrationTip }),
    baseCommits: Object.values(taskVerification ?? {}).flatMap(({ baseCommit }) => baseCommit === undefined ? [] : [baseCommit]),
  });
}

/**
 * Judge the integration tip of a compiler 8-vcs or compiler 9 adjudication that accepts at least one task or carries a critic claim.
 * More than 64 heads refuse before any read. Then the gate observes the tip of the pinned ref and the ancestry of each accepted head.
 * An unmerged head or an unresolved suite gives the failure from that observation, with no suite run and no binding.
 * A resolved suite runs one integration attempt for the same tip in the local executor.
 *
 * Only the terminal observation of the attempt gives a verdict. Right before the commit, the gate observes the tip and the heads again and reads the binding again.
 * A moved ref commits nothing and starts one fresh attempt, also when the move stopped the attempt. A second move in the call refuses as a pending result.
 * The result goes into the judgement inputs, so the commit judges again with the same input. The record goes into the bundle.
 *
 * A compiler 9 gate also puts the observed tip, the suite evidence and the critic segment into the inputs. The critic and the boundary are judged there.
 * The critic segment reads the config and the catalog of the checkout. A config that differs from the pinned bytes refuses before the segment runs.
 */
async function integrationGate(call: SettlementCall, judgement: SettlementJudgement): Promise<IntegrationGate> {
  const capsule = call.namedAuthority.capsule;
  const { integration, scope, verificationProfile } = capsule.settlementContract;
  const gitPath = processObservationalGitPath();
  if (integration === undefined || scope === undefined || verificationProfile === undefined) {
    return { kind: 'refused', result: integrationRefusal('The integration gate lacks its pinned terms. Nothing was recorded.') };
  }
  if (gitPath === undefined) {
    return { kind: 'refused', result: integrationRefusal('No usable Git executable observes the integration ref. Nothing was recorded.') };
  }
  const heads = integrationHeads(call, judgement);
  if (heads === undefined) return { kind: 'refused', result: integrationRefusal('An accepted task has no exact head for the integration gate. Nothing was recorded.') };
  if (heads.length > 64) {
    return { kind: 'refused', result: integrationRefusal(`The integration subject binds at most 64 accepted heads, and this batch has ${heads.length}. Nothing was recorded.`) };
  }
  const bundles = call.deps.bundleStore ?? call.ctx.eventStore.bundleStore;
  const ref = integration.ref;
  for (;;) {
    const first = await observeIntegration(gitPath, scope, ref, heads);
    if (first.kind === 'refused') return { kind: 'refused', result: integrationRefusal(`The integration observation refused: ${first.reason}. Nothing was recorded.`) };
    let failure: IntegrationFailure | undefined;
    let bound: { readonly attemptId: string; readonly request: string; readonly evidenceDigest: string } | undefined;
    let stopped: ToolResult | undefined;
    if (first.unmerged.length > 0) {
      failure = { ref, message: `the tip ${first.tip} does not contain the accepted head(s) ${first.unmerged.join(', ')}` };
    } else if (verificationProfile.integration.command.state !== 'resolved') {
      failure = { ref, message: unresolvedIntegrationMessage(scope, verificationProfile) };
    } else {
      const { outcome, binding } = await runIntegrationAttempt({ eventStore: call.ctx.eventStore, bundles, streamId: call.streamId,
        outerOperationId: call.operationId, ref, tip: first.tip, heads, preparedDigest: capsuleDigest(capsule), scope, profile: verificationProfile });
      if (outcome.kind === 'refused' || outcome.kind === 'pending') {
        stopped = outcome.result;
      } else if (binding === undefined) {
        return { kind: 'refused', result: integrationRefusal('The integration attempt has no binding. Nothing was recorded.') };
      } else {
        bound = { attemptId: binding.attemptId, request: binding.request, evidenceDigest: outcome.evidenceDigest };
        if (outcome.kind === 'failed') failure = { ref, message: outcome.message };
      }
    }
    const final = await observeIntegration(gitPath, scope, ref, heads);
    if (final.kind === 'refused') return { kind: 'refused', result: integrationRefusal(`The integration observation refused: ${final.reason}. Nothing was recorded.`) };
    const moved = final.tip !== first.tip || canonicalJson(final.unmerged) !== canonicalJson(first.unmerged);
    if (stopped !== undefined && !moved) return { kind: 'refused', result: stopped };
    const intact = bound === undefined || await integrationAttemptIntact(call.ctx.eventStore, bundles, bound.attemptId, bound.request);
    if (moved || !intact) {
      if (call.integrationMoved === true) {
        return { kind: 'refused', result: hostedPendingResult(new HostedAdequacyPending(
          'The integration ref moved twice during this settle call. Nothing was recorded. Settle the same batch again.')) };
      }
      call.integrationMoved = true;
      continue;
    }
    call.integration = { ref, tip: final.tip, observedAt: final.observedAt,
      ...(bound === undefined ? {} : { attemptBinding: bound.attemptId, suiteEvidenceDigest: bound.evidenceDigest }) };
    const staged = compilerPolicy(capsule.provenance.compilerVersion).stages;
    if (staged) {
      call.inputs = { ...call.inputs, integrationObserved: { ref, tip: final.tip,
        ...(bound === undefined || failure !== undefined ? {} : { suiteEvidenceDigest: bound.evidenceDigest }) } };
      const documents = call.inputs.documents;
      if (documents !== undefined) {
        const documentObservations = await observeBatchDocuments(capsule, documents, gitPath, final.tip);
        call.inputs = { ...call.inputs, documentObservations };
      }
      const critic = call.inputs.critic;
      const stage = critic === undefined ? undefined : criticStageOf(capsule, critic.stageId);
      if (critic !== undefined && stage !== undefined && critic.reviewedTip === final.tip && critic.blockedReason === undefined) {
        const base = Object.values(capsule.settlementContract.taskVerification ?? {})[0]?.baseCommit;
        const diff = base === undefined ? undefined : await observeIntegrationDiff(gitPath, scope, ref, base, final.tip);
        const reading = await readCheckout(call, scope, verificationProfile, true);
        if (reading.kind === 'changed') return { kind: 'refused', result: changedConfig(call, reading) };
        call.inputs = { ...call.inputs, criticSegment: runCriticSegment({ claim: critic, tip: final.tip, diff, checkout: scope.checkout,
          workflowType: call.workflowType, phase: stage.stepId, invariantIds: stage.reviewContext.invariantIds }) };
      }
    }
    if (failure === undefined && !staged) return { kind: 'judged', judgement };
    if (failure !== undefined) call.inputs = { ...call.inputs, integrationFailure: failure };
    return { kind: 'judged', judgement: (await readAndJudge(call)).judgement };
  }
}

/** The trigger of each row of a settle move. */
const SETTLE_TRIGGER = 'settle';

/** The prefix of the warning when the state document cannot follow a settle move. */
const PHASE_LEVEL_FAILED = 'PHASE_LEVEL_FAILED';

/** The reason of a commit that did not decide the phase. */
type NotDecidedReason = Extract<PhaseMove, { readonly kind: 'not-decided' }>['reason'];

/** The reason of a commit that decided and kept the phase. */
type StayedReason = Extract<PhaseMove, { readonly kind: 'stayed' }>['reason'];

/** The phase decision of one settle commit: the receipt field, and the rows of a move with no stamp. */
interface PhaseDecision {
  readonly phaseMove: PhaseMove;
  readonly rows: readonly EventInput[];
}

/** The decision of a commit that did not decide. It appends no row. */
function notDecided(reason: NotDecidedReason): PhaseDecision {
  return { phaseMove: { kind: 'not-decided', reason }, rows: [] };
}

/** The decision of a commit that decided and kept the phase. It appends no row, and it lists each edge verdict. */
function stayed(phase: string, reason: StayedReason, edges: readonly EdgeVerdict[]): PhaseDecision {
  return { phaseMove: { kind: 'stayed', phase, reason, edges: [...edges] }, rows: [] };
}

/**
 * Compiles the definition that a capsule pins into its decide form. A kernel-only pin of an earlier compiler,
 * an extension that breaks a reference rule and a condition that does not compile each give `undefined`.
 */
function pinnedDecideDefinition(workflowType: string, definition: WorkflowDefinitionV1, skips?: readonly string[]): DecideDefinition | undefined {
  const extension = pinnedExtensionOf(definition);
  if (extension === undefined) return undefined;
  if (validateExtension(definition, definition, extension).length > 0) return undefined;
  try {
    return compileDecideDefinition(workflowType, { ...definition, exarchos: extension }, skips);
  } catch {
    return undefined;
  }
}

/** True when the configured skip list names a step or a group of the pinned definition. */
function skipsAPinnedStep(def: DecideDefinition, skipPhases: readonly string[] | undefined): boolean {
  return (skipPhases ?? []).some(
    (skip) => def.steps.some((step) => step.stepId === skip) || def.groups.some((group) => group.groupId === skip),
  );
}

/**
 * True when an edge is plain. A plain edge keeps its source and its target in the same groups, and it has no fix-cycle
 * flag and no revision flag. An edge into the cancel target is not plain, because its move gives the cancel trail.
 */
function isPlainEdge(def: DecideDefinition, edge: DecideEdge): boolean {
  const groupOf = (phase: string): string | undefined => def.steps.find((step) => step.stepId === phase)?.groupId;
  return (
    groupOf(edge.from) === groupOf(edge.to) &&
    edge.isFixCycle !== true &&
    edge.isRevision !== true &&
    edge.to !== def.cancel?.to
  );
}

/** Returns a stored row of a commit snapshot as a workflow event. The fold reads only the identity, the type and the data. */
function workflowEventOf(stored: DecideOnceStoredEvent): WorkflowEvent {
  return {
    streamId: stored.streamId,
    sequence: stored.sequence,
    type: stored.type,
    timestamp: stored.timestamp,
    schemaVersion: typeof stored.schemaVersion === 'string' ? stored.schemaVersion : '1.0',
    ...(stored.data === undefined ? {} : { data: stored.data }),
  };
}

/** The inputs of the phase decision of one settle commit: the outcome, the revision and the rows of the write transaction. */
interface PhaseDecisionInput {
  readonly call: SettlementCall;
  readonly outcome: SettlementOutcome;
  readonly revised: boolean;
  readonly events: readonly DecideOnceStoredEvent[];
  readonly version: number;
  /** The judgement inside the commit. Its critic verdict and boundary say which stages this batch judged. */
  readonly judgement: SettlementJudgement;
  /** The settlement record of the commit. A compiler 9 walk folds it before it decides, so its critic and boundary reach the guards. */
  readonly record: { readonly type: string; readonly data: Record<string, unknown>; readonly timestamp: string };
}

/**
 * True when a walk can take an edge. The edge is explicit, it has no route, no fix-cycle flag and no revision flag,
 * and it does not reach the cancel target. A walk crosses a group boundary, so a group exit is walkable.
 */
function isWalkableEdge(def: DecideDefinition, edge: DecideEdge, routes: boolean): boolean {
  const route = edge.route.node;
  return (routes || (route.kind === 'all' && route.operands.length === 0)) && edge.isFixCycle !== true
    && edge.isRevision !== true && edge.to !== def.cancel?.to;
}

/**
 * True when a move from a step of the pinned stage path stays on that path.
 * The target is the next stage step. After the last stage, the target is a terminal step or a step that is no stage of the pinned definition.
 * The locator ends the path before such a step. A source step that is no stage gives false.
 */
function onPinnedPath(def: DecideDefinition, call: SettlementCall, from: string, to: string): boolean {
  const stages = call.inputs.capsule.graph.stages ?? [];
  const index = stages.findIndex(stage => stage.stepId === from);
  if (index < 0) return false;
  const next = stages[index + 1]?.stepId;
  if (next !== undefined) return to === next;
  if (def.steps.some(step => step.stepId === to && step.isFinal)) return true;
  const extension = pinnedExtensionOf(call.pinnedDefinition);
  return extension !== undefined && def.steps.some(step => step.stepId === to)
    && stageKindOf({ ...call.pinnedDefinition, exarchos: extension }, to) === undefined;
}

/**
 * The admitted edge out of a step that the pinned stage path names, when more than one explicit edge admits.
 * The path names the next stage step, or a terminal step after the last stage. Only one admitted edge can reach that target.
 */
function pinnedPathEdge(def: DecideDefinition, call: SettlementCall, from: string, verdicts: readonly { readonly transitionId: string; readonly verdict: string }[]): DecideEdge | undefined {
  const allowed = new Set(verdicts.filter(verdict => verdict.verdict === 'allow').map(verdict => verdict.transitionId));
  const candidates = def.edges.filter(edge => edge.from === from && allowed.has(edge.transitionId) && onPinnedPath(def, call, from, edge.to));
  return candidates.length === 1 ? candidates[0] : undefined;
}

/**
 * The steps of the stages that one staged judgement judged. The task-batch step always counts.
 * A single-agent, verify or document step counts when the judgement lists it in its judged stages.
 * The caller reaches this only after the immutable checks, which make sure that each task of the latest graph is accepted and complete.
 * The critic step counts on an APPROVED verdict, and the boundary step counts when the judgement reached the boundary.
 */
function judgedStageSteps(call: SettlementCall, judgement: SettlementJudgement): ReadonlySet<string> {
  const judged = new Set<string>((judgement.judgedStages ?? []).map(stage => stage.stepId));
  for (const stage of call.inputs.capsule.graph.stages ?? []) {
    if (stage.kind === 'task-batch') judged.add(stage.stepId);
    if (stage.kind === 'critic' && judgement.verdict.critic?.stepId === stage.stepId && judgement.verdict.critic.verdict === 'APPROVED') {
      judged.add(stage.stepId);
    }
    if (stage.kind === 'boundary' && judgement.boundary?.stepId === stage.stepId) judged.add(stage.stepId);
  }
  return judged;
}

/** True when each unresolved entry of a corrective judgement names a stage of the capsule, so each task is accepted. */
function onlyStagesUnresolved(call: SettlementCall, outcome: SettlementOutcome, judgement: SettlementJudgement): boolean {
  if (outcome !== 'corrective-capsule' || judgement.verdict.unresolved.length === 0) return false;
  const stages = new Set((call.inputs.capsule.graph.stages ?? []).map(stage => stage.stageId));
  return judgement.verdict.unresolved.every(entry => stages.has(entry.taskId));
}

/** One stored row of the commit snapshot, the record or a planned hop row, as a workflow event for the in-memory fold. */
function plannedEventOf(streamId: string, sequence: number, timestamp: string, row: { readonly type: string; readonly data?: unknown }): WorkflowEvent {
  return {
    streamId, sequence, type: row.type, timestamp, schemaVersion: '1.0',
    ...(isRecord(row.data) ? { data: row.data } : {}),
  };
}

/**
 * Named and latest authority must agree before a settlement moves the phase. The named definition freezes skip routing.
 * A compiler 8 commit takes one plain explicit edge. A staged commit walks: it decides, adds the rows of the move to the in-memory fold,
 * and decides again. The fold starts with the record of the commit, and each hop starts at a step whose stage this batch judged.
 *
 * A compiler 9 walk takes no route edge. A compiler 10 walk takes a route edge, but no fix-cycle, revision or cancel edge.
 * When more than one edge admits, a compiler 10 walk takes the one edge to the next step of the pinned stage path.
 * A compiler 10 walk never leaves that path. An admitted edge off the path stops the walk, and a first hop off the path stays with `edge-not-plain`.
 *
 * A NEEDS_FIXES critic thus leaves the phase at the critic step. Each move joins the current coordinate and the frozen gate floor of the target.
 *
 * The commit stores the hop rows first and the record last, because replay and standing find the record at the tail sequence.
 */
function phaseDecisionOf(input: PhaseDecisionInput): PhaseDecision {
  const { call, outcome, revised, events, version, judgement } = input;
  const staged = compilerPolicy(call.inputs.capsule.provenance.compilerVersion).stages;
  const stageCorrective = staged && onlyStagesUnresolved(call, outcome, judgement);
  if (!SETTLEMENT_OUTCOME_RULES[outcome].movesPhase && !stageCorrective) return notDecided('outcome-does-not-move');
  if (revised) return notDecided('design-revision');
  const named = call.namedAuthority;
  const latest = call.latestAuthority;
  if (named.selection.record.planRecordDigest !== latest.selection.record.planRecordDigest
    || named.capsule.identity.definitionVersion !== latest.capsule.identity.definitionVersion
    || canonicalJson(named.skipPhases ?? null) !== canonicalJson(latest.skipPhases ?? null)) {
    return notDecided('prepared-authority-mismatch');
  }
  if (compilerPolicy(call.inputs.capsule.provenance.compilerVersion).immutable
    && !latest.capsule.graph.tasks.every(task => {
      const run = call.runs.get(task.taskId);
      return run === undefined ? call.inputs.acceptedStanding?.has(task.taskId) === true
        : run.kind === 'ran' && run.outcome.kind === 'verified';
    })) return notDecided('outcome-does-not-move');
  const def = pinnedDecideDefinition(call.workflowType, call.pinnedDefinition, named.skipPhases);
  if (def === undefined) return notDecided('unpinned-definition');
  const options = transitionOptionsOf(call.ctx.projectConfig);
  if (named.skipPhases === undefined && skipsAPinnedStep(def, options?.skipPhases)) return notDecided('skip-phases-config');
  const guardOptions = { config: options ?? {}, ...(latest.kind === 'typed' ? { authoritativeTasks: latest.snapshot.tasks } : {}) };
  let rows: WorkflowEvent[];
  let prior: Readonly<Record<string, unknown>>;
  let guardInput: Record<string, unknown>;
  try {
    rows = migrateEvents(events).map(workflowEventOf);
    if (staged) rows.push(plannedEventOf(call.streamId, version + 1, input.record.timestamp, input.record));
    prior = { ...foldWorkflowState(rows) };
    guardInput = { ...foldGuardInput(rows, guardOptions) };
  } catch {
    return notDecided('fold-failed');
  }
  if (compilerPolicy(call.inputs.capsule.provenance.compilerVersion).immutable) {
    const statuses = rowStatusByTask(rows);
    if (!latest.capsule.graph.tasks.every(task => statuses.get(task.taskId) === 'complete')) return notDecided('outcome-does-not-move');
  }
  const from = typeof prior.phase === 'string' ? prior.phase : '';
  const judged = staged ? judgedStageSteps(call, judgement) : new Set<string>();
  if (staged) {
    if (!judged.has(from)) return notDecided(stageCorrective ? 'outcome-does-not-move' : 'off-batch-step');
  } else if (!(compilerPolicy(call.inputs.capsule.provenance.compilerVersion).immutable ? latest.capsule : call.inputs.capsule).graph.tasks.every((task) => task.stepId === from)) {
    return notDecided('off-batch-step');
  }
  const limit = staged ? Math.max(1, call.inputs.capsule.graph.stages?.length ?? 1) : 1;
  const hops: PhaseMoveHop[] = [];
  const moveRows: EventInput[] = [];
  let phase = from;
  let attempt: unknown = readPhaseAttemptId(prior);
  let first: { readonly transitionId: string; readonly guardId?: string } | undefined;
  const routes = compilerPolicy(call.inputs.capsule.provenance.compilerVersion).workflowStages;
  for (let hop = 0; hop < limit; hop += 1) {
    const decided = decide(def, guardInput, { kind: 'settle' });
    const pinnedMove = routes && decided.kind === 'stay' ? pinnedPathEdge(def, call, phase, decided.verdicts) : undefined;
    if (decided.kind !== 'admit' && pinnedMove === undefined) {
      if (hops.length > 0) break;
      if (decided.kind === 'stay') {
        const admitted = decided.verdicts.filter((verdict) => verdict.verdict === 'allow').length;
        return stayed(from, admitted === 0 ? 'no-edge-admits' : 'edges-admit', decided.verdicts);
      }
      return stayed(from, 'no-edge-admits', []);
    }
    const move = pinnedMove ?? (decided.kind === 'admit' ? decided.move : undefined);
    const verdicts = decided.kind === 'admit' || decided.kind === 'stay' ? decided.verdicts : [];
    if (move === undefined || move.edgeKind !== 'explicit' || !(staged ? isWalkableEdge(def, move, routes) : isPlainEdge(def, move))
      || (routes && !onPinnedPath(def, call, phase, move.to))) {
      if (hops.length > 0) break;
      return stayed(from, 'edge-not-plain', verdicts);
    }
    const phaseAttemptId = allocatePhaseAttemptId(call.streamId, phase, move.to, attempt, version + moveRows.length);
    const priorCoordinate = statedCoordinate(guardInput);
    const floor = mergeFloors([
      priorCoordinate === null ? null : { coordinates: [priorCoordinate] },
      frozenFloorOf(rows, move.to),
    ]);
    const result = phaseMoveEvents(def, { ...guardInput, _pendingPhaseAttemptId: phaseAttemptId }, move, floor);
    if (!result.success) {
      if (hops.length > 0) break;
      return stayed(from, 'phase-blocked', verdicts);
    }
    const moveEvents = result.events.map((event) => ({ ...event, trigger: SETTLE_TRIGGER }));
    const hopRows = phaseRowsOf(moveEvents, call.streamId, { guardId: move.guardId, rows }).map((row) => ({ ...row }));
    for (const row of hopRows) {
      rows.push(plannedEventOf(call.streamId, version + moveRows.length + 2, input.record.timestamp, row));
      moveRows.push(row);
    }
    hops.push({ from: phase, to: move.to, transitionId: move.transitionId });
    first ??= { transitionId: move.transitionId, ...(move.guardId === undefined ? {} : { guardId: move.guardId }) };
    phase = move.to;
    attempt = phaseAttemptId;
    if (!staged || !judged.has(phase)) break;
    try {
      guardInput = { ...foldGuardInput(rows, guardOptions) };
    } catch {
      break;
    }
  }
  if (first === undefined || typeof attempt !== 'string') return stayed(from, 'no-edge-admits', []);
  return {
    phaseMove: {
      kind: 'moved',
      from,
      to: phase,
      transitionId: first.transitionId,
      ...(first.guardId === undefined ? {} : { guardId: first.guardId }),
      phaseAttemptId: attempt,
      ...(hops.length > 1 ? { path: hops } : {}),
    },
    rows: moveRows,
  };
}

/**
 * Levels the state document with the phase that a commit moved, and returns the warnings of the level. A receipt with no
 * move levels nothing. A stream with no document gets no level and no warning. A failed level gives one warning that
 * starts with `PHASE_LEVEL_FAILED`, and the verdict and the rows stand.
 */
async function levelMovedPhase(stateDir: string, streamId: string, receipt: SettlementReceipt, eventStore: EventStore): Promise<string[]> {
  const move = receipt.phaseMove;
  if (move?.kind !== 'moved') return [];
  const level = await levelPhaseInStateDocument(path.join(stateDir, `${streamId}.state.json`), eventStore, streamId);
  if (level.kind !== 'failed') return [];
  orchestrateLogger.warn({ streamId, phase: move.to, level }, 'settle: the state document did not follow the phase move');
  return [
    `${PHASE_LEVEL_FAILED}: the stream moved the phase to '${move.to}', and the state document did not follow after ` +
      `${level.attempts} attempt(s): ${level.error}. The rows are authoritative, and exarchos describe reads the phase from them. ` +
      'The next settlement that moves the phase levels the document again.',
  ];
}

/** The critic field of a settlement record and receipt, from the critic verdict of a judgement. */
function settledCriticOf(critic: SettlementJudgement['verdict']['critic']): SettledCritic | undefined {
  if (critic === undefined) return undefined;
  return { stepId: critic.stepId, verdict: critic.verdict, tip: critic.tip, ...(critic.dimensions === undefined ? {} : { dimensions: { ...critic.dimensions } }) };
}

/**
 * Puts the bundle of a judgement in custody, then commits its record. The commit folds the rows of its
 * write transaction after the event migration, as each read before it does, and judges the batch
 * again. A changed key, a needed segment or a needed evidence check throws `SettlementReadsChanged`.
 * Then the transaction appends nothing, and the bundle stays as an orphan blob.
 *
 * The revision of a decision round takes its content from the judgement inside the commit, and its
 * number from the same rows. The rows of a phase move come after the revision, from the same rows. The
 * record is the last event, and the tail sequence comes from a read inside the write lock. After the
 * commit, a moved phase levels the state document.
 */
async function commitJudgement(
  call: SettlementCall,
  judgement: SettlementJudgement,
  warnings: readonly string[],
): Promise<ToolResult> {
  const { ctx, deps, streamId, identity, operationId, requestDigest, batchLabel, decisions, reads, runs, inputs } =
    call;
  const { claims, deviations, round } = inputs;
  const deciding = round === DECISION_ROUND;
  const key = judgementKey(judgement);
  const { verdict, traces } = judgement;

  const unresolved = unresolvedOnReceipt(verdict.unresolved, traces);
  const settledAt = new Date().toISOString();
  const settledCritic = settledCriticOf(verdict.critic);
  const settledBoundary = judgement.boundary === undefined ? undefined
    : { ref: judgement.boundary.ref, tip: judgement.boundary.tip, suiteEvidenceDigest: judgement.boundary.suiteEvidenceDigest };
  const judgedStages = judgement.judgedStages === undefined || judgement.judgedStages.length === 0 ? undefined
    : judgement.judgedStages.map((stage) => stage.kind === 'document' ? { ...stage, paths: [...stage.paths] } : { ...stage });

  const bytes = encodeSettlementBundle({
    bundleVersion: SETTLEMENT_BUNDLE_VERSION,
    kind: SETTLEMENT_BUNDLE_KIND,
    operationId,
    streamId,
    requestDigest,
    capsule: identity,
    outcome: verdict.outcome,
    acceptedTasks: [...verdict.acceptedTasks],
    findings: [...verdict.findings],
    claims: claims.map(claimTraceOf),
    deviations: deviations.map((deviation) => ({
      deviationKind: deviation.deviationKind,
      statement: deviation.statement,
      ...(deviation.affectedTasks !== undefined ? { affectedTasks: [...deviation.affectedTasks] } : {}),
      ...(deviation.proposedChange !== undefined ? { proposedChange: deviation.proposedChange } : {}),
    })),
    decisions: [...decisions],
    ...(round > 0 ? { round } : {}),
    adjudicated: verdict.adjudicated,
    verification: traces.map((trace) => bundleTraceOf(trace, runs.get(trace.taskId))),
    ...(call.integration === undefined ? {} : { integration: call.integration }),
    ...(inputs.critic === undefined ? {} : { criticClaim: criticTraceOf(inputs.critic) }),
    ...(settledCritic === undefined ? {} : { critic: settledCritic }),
    ...(settledBoundary === undefined ? {} : { boundary: settledBoundary }),
    ...(inputs.documents === undefined ? {} : { documentClaims: documentTracesOf(inputs.documents) }),
    ...(judgedStages === undefined ? {} : { judgedStages }),
    settledAt,
  });

  const bundles = deps.bundleStore ?? ctx.eventStore.bundleStore;
  const artifactId = settlementBundleArtifactId(identity.batchId, identity.capsuleVersion);
  const outer = outerCorrelation(ctx);

  const countsByKind = new Map<string, number>();
  for (const finding of verdict.findings) {
    countsByKind.set(finding.kind, (countsByKind.get(finding.kind) ?? 0) + 1);
  }
  const findingCounts = [...countsByKind.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([kind, count]) => ({ kind, count }));

  return bundles.putThenReference(artifactId, bytes, async (ref: BundleRefV1) => {
    const data: Record<string, unknown> = ExecutionSettledData.parse({
      operationId,
      workflowId: identity.workflowId,
      capsuleVersion: identity.capsuleVersion,
      batchId: identity.batchId,
      definitionVersion: identity.definitionVersion,
      outcome: verdict.outcome,
      ...(round > 0 ? { round } : {}),
      acceptedTasks: verdict.acceptedTasks,
      ...(verdict.unresolved.length > 0 ? { unresolvedTasks: verdict.unresolved } : {}),
      ...(verdict.rationales.length > 0 ? { rationales: verdict.rationales } : {}),
      findingCounts,
      ...(settledCritic === undefined ? {} : { critic: settledCritic }),
      ...(settledBoundary === undefined ? {} : { boundary: settledBoundary }),
      ...(judgedStages === undefined ? {} : { judgedStages }),
      adjudicated: verdict.adjudicated,
      requestDigest,
      bundleRefs: [ref],
    });

    return runWithDispatchContext(outer, async (): Promise<ToolResult> => {
      const record = stampFromAmbient({
        type: EXECUTION_SETTLED_SETTLEMENT.type,
        data,
        timestamp: settledAt,
        schemaVersion: EXECUTION_SETTLED_SETTLEMENT.custodyFromSchemaVersion,
      });
      const pending = SETTLEMENT_OUTCOME_RULES[verdict.outcome].holds && !deciding
        ? pendingDeviationsOf(identity, deviations)
        : [];
      const settlement: SettlementOfFact = {
        operationId,
        workflowId: identity.workflowId,
        capsuleVersion: identity.capsuleVersion,
        batchId: identity.batchId,
      };
      const proposals = pending.map((proposal) =>
        stampFromAmbient({
          type: DEVIATION_PROPOSED_TYPE,
          data: DeviationProposedData.parse({
            operationId: settlement.operationId,
            workflowId: settlement.workflowId,
            capsuleVersion: settlement.capsuleVersion,
            batchId: settlement.batchId,
            deviationId: proposal.deviationId,
            deviationKind: proposal.deviationKind,
            statement: proposal.statement,
            ...(proposal.affectedTasks !== undefined ? { affectedTasks: proposal.affectedTasks } : {}),
          }),
          timestamp: settledAt,
        }),
      );
      const decidedRows = decisions.map((decision) =>
        stampFromAmbient({
          type: DEVIATION_DECIDED_TYPE,
          data: DeviationDecidedData.parse({ ...settlement, ...decision }),
          timestamp: settledAt,
        }),
      );
      const revisionStamp = stampFromAmbient({ type: DESIGN_REVISED_TYPE, timestamp: settledAt });

      try {
        const persisted = await ctx.eventStore
          .getAppender()
          .decideOnce<SettlementReceipt>(operationId, requestDigest, (tx) => {
            const snapshot = tx.readStream(streamId);
            const rows = migrateEvents(snapshot.events);
            if (call.heldOrigin !== undefined && !call.heldOrigin(rows,
              id => ctx.eventStore.getAppender().ensureSqliteBackendSync().lookupOperationClaim(id))) {
              throw new SettlementReadsChanged(batchLabel);
            }
            if (!recheckPreparedAuthority(call.latestAuthority.selection, rows)) {
              throw new SettlementReadsChanged(batchLabel);
            }
            if (compilerPolicy(call.namedAuthority.capsule.provenance.compilerVersion).immutable) {
              const backend = ctx.eventStore.getAppender().ensureSqliteBackendSync();
              for (const [taskId, run] of runs) {
                if (run.kind !== 'ran' || run.outcome.kind !== 'verified') continue;
                const proof = run.trace.operationId === undefined ? undefined : call.standingProofs.get(run.trace.operationId);
                if (proof === undefined || proof.taskId !== taskId || canonicalJson(proof.coordinate) !== canonicalJson(run.coordinate)) {
                  throw new SettlementReadsChanged(batchLabel);
                }
              }
              for (const proof of inputs.acceptedStanding?.values() ?? []) {
                if (call.standingProofs.get(proof.segmentOperationId) !== proof) throw new SettlementReadsChanged(batchLabel);
              }
              for (const proof of call.standingProofs.values()) {
                if (!proof.recheck(rows, id => backend.lookupOperationClaim(id))) throw new SettlementReadsChanged(batchLabel);
              }
            }
            const committed = judgeSettlement(inputs, settlementFactsOf(rows, reads), runs);
            if (
              judgementKey(committed) !== key ||
              committed.needsSegment.length > 0 ||
              committed.needsEvidenceCheck.length > 0
            ) {
              throw new SettlementReadsChanged(batchLabel);
            }
            const revised = designRevisionContentOf(identity, committed.revising);
            const revision =
              revised === undefined
                ? undefined
                : designRevisionOf(snapshot.events, revised, revisionStamp, settlement, ref);
            const phase = phaseDecisionOf({
              call,
              outcome: verdict.outcome,
              revised: revision !== undefined,
              events: snapshot.events,
              version: snapshot.version,
              judgement: committed,
              record: { type: record.type, data, timestamp: settledAt },
            });
            const phaseRows = phase.rows.map((row) => stampFromAmbient({ ...row, timestamp: settledAt }));
            const events = [
              ...proposals,
              ...decidedRows,
              ...(revision !== undefined ? [revision.row] : []),
              ...phaseRows,
              record,
            ];
            return {
              streamId,
              events,
              result: {
                operationId,
                streamId,
                capsule: identity,
                outcome: verdict.outcome,
                round,
                acceptedTasks: verdict.acceptedTasks,
                ...(unresolved.length > 0 ? { unresolved } : {}),
                findings: verdict.findings,
                adjudicated: verdict.adjudicated,
                requestDigest,
                tailSequence: snapshot.version + events.length,
                verification: traces,
                bundleRefs: [ref],
                ...(pending.length > 0 ? { pendingDeviations: pending } : {}),
                ...(deciding ? { decisions } : {}),
                ...(revision !== undefined ? { designRevision: revision.receipt } : {}),
                ...(settledCritic === undefined ? {} : { critic: settledCritic }),
                ...(settledBoundary === undefined ? {} : { boundary: settledBoundary }),
                ...(judgedStages === undefined ? {} : { judgedStages }),
                phaseMove: phase.phaseMove,
              },
            };
          });
        return repairSettlement({ ctx, deps, stateDir: call.stateDir, streamId, capsuleVersion: identity.capsuleVersion },
          persisted, inputs.capsule, warnings);
      } catch (error) {
        if (error instanceof OperationDigestMismatchError) {
          return refused(
            'OPERATION_DIGEST_MISMATCH',
            `${batchLabel} was settled under a different request while this call was ` +
              'adjudicating. Its verdict was NOT persisted.',
          );
        }
        throw error;
      }
    });
  });
}

/**
 * The refusal when the reads of a batch changed before each commit of the call. Nothing was recorded.
 * The segments that verified tasks stay recorded, and a retry of the batch replays them.
 */
function readsKeptChanging(batchLabel: string): ToolResult {
  return refused(
    'CONCURRENCY_CONFLICT',
    `the reads that decide the verdict of ${batchLabel} changed before each of its ` +
      `${MAX_SETTLE_ATTEMPTS} commits, so nothing was recorded: no verdict and no settlement claim. The ` +
      'segments that verified tasks stay recorded. Settle the same batchId again: the retry replays those ' +
      'segments and runs none of their gates again.',
  );
}

/** Normalized identity inputs permit receipt lookup without immutable custody. */
interface ReplayRequest {
  readonly ctx: DispatchContext;
  readonly deps: SettleDeps;
  readonly stateDir: string;
  readonly streamId: string;
  readonly capsuleVersion: number;
  readonly batchId: string;
  readonly round: number;
  readonly decisions: readonly SettlementDecision[];
  readonly claims: readonly SettlementClaim[];
  readonly deviations: readonly ProposedDeviation[];
  readonly critic?: CriticClaim;
  readonly documents?: readonly DocumentClaim[];
  readonly submitted?: ExarchosCapsuleV1;
}

/** Actual claims decide replay. Ledger rows only supply candidate keys for historical workflow identities. */
async function replaySettlement(request: ReplayRequest): Promise<ToolResult | undefined> {
  const { ctx, streamId, capsuleVersion, batchId, round, submitted } = request;
  const rows = await ctx.eventStore.query(streamId);
  const workflowIds = new Set([streamId]);
  for (const row of rows) {
    if (row.type !== 'execution.settled' && row.type !== 'workflow.prepared') continue;
    if (isRecord(row.data) && row.data.capsuleVersion === capsuleVersion && typeof row.data.workflowId === 'string') {
      workflowIds.add(row.data.workflowId);
    }
  }
  for (const workflowId of workflowIds) {
    const candidate = { workflowId, capsuleVersion, batchId, definitionVersion: '', designVersion: '' };
    const operationId = settlementClaimKey(streamId, candidate, round);
    const claim = ctx.eventStore.getAppender().ensureSqliteBackendSync().lookupOperationClaim<SettlementReceipt>(operationId);
    if (claim === undefined) continue;
    const decoded = SettlementReceiptData.safeParse(claim.result);
    if (!decoded.success) return refused('CAPSULE_UNRESOLVED', 'The persisted settlement receipt is invalid.');
    const receipt = claim.result;
    if (claim.streamId !== streamId || receipt.streamId !== streamId || receipt.operationId !== operationId || (receipt.round ?? 0) !== round
      || receipt.capsule.capsuleVersion !== capsuleVersion || receipt.capsule.batchId !== batchId
      || receipt.capsule.workflowId !== workflowId || settlementClaimKey(streamId, receipt.capsule, round) !== operationId
      || receipt.requestDigest !== claim.requestDigest) {
      return refused('CAPSULE_UNRESOLVED', 'The persisted settlement claim identity is inconsistent.');
    }
    if (submitted !== undefined) {
      const recorded = preparedRecordOf(rows, capsuleVersion);
      if (recorded === undefined || capsuleDigest(submitted) !== recorded.record.capsuleDigest) {
        return refused('CAPSULE_DIGEST_MISMATCH', 'The submitted capsule differs from the recorded capsule.');
      }
    }
    const digest = round === DECISION_ROUND ? decisionDigestOf(streamId, receipt.capsule, request.decisions)
      : requestDigestOf(streamId, receipt.capsule, request.claims, request.deviations, request.critic, request.documents);
    if (claim.requestDigest !== digest) return refused('OPERATION_DIGEST_MISMATCH',
      `Batch '${batchId}' was already ${round === DECISION_ROUND ? 'decided' : 'settled'} under a different request.`);
    return repairSettlement(request, receipt);
  }
  return undefined;
}

/** Missing custody limits supplemental repair. Accepted task writes retain their receipt-bearing failure contract. */
async function repairSettlement(
  request: Pick<ReplayRequest, 'ctx' | 'deps' | 'stateDir' | 'streamId' | 'capsuleVersion'>,
  receipt: SettlementReceipt,
  knownCapsule?: ExarchosCapsuleV1,
  priorWarnings: readonly string[] = [],
): Promise<ToolResult> {
  const { ctx, deps, stateDir, streamId, capsuleVersion } = request;
  const warnings = [...priorWarnings];
  if (outcomeVerifies(receipt.outcome)) {
    let capsule = knownCapsule;
    try {
      if (capsule === undefined) {
        const rows = await ctx.eventStore.query(streamId);
        const record = preparedRecordOf(rows, capsuleVersion);
        const selected = record === undefined ? undefined
          : selectPreparedAuthority(rows.filter(row => row.sequence <= record.sequence), streamId);
        if (selected === undefined) throw new Error('Missing named authority');
        capsule = (await loadPreparedCustody(selected, deps.bundleStore ?? ctx.eventStore.bundleStore)).capsule;
      }
    } catch {
      warnings.push('SUPPLEMENTAL_REPAIR_UNAVAILABLE: named custody is unavailable. Only accepted task IDs can be repaired.');
    }
    const completed = completedTasksOf(await ctx.eventStore.query(streamId, { type: 'task.completed' })).ids;
    const recorded = capsule === undefined ? [...new Set(receipt.acceptedTasks)].filter(id => completed.has(id)).sort()
      : recordedCompleteTasks(capsule, receipt.acceptedTasks, completed);
    if (recorded.length > 0) {
      const sync = await bringDocumentLevel(stateDir, streamId, recorded);
      if (sync.kind === 'failed') return documentNotLevel(sync, 'The batch verdict and complete tasks are recorded',
        'The verdict is on `error.settlementReceipt`. Nothing is adjudicated twice. ' + DOCUMENT_REPAIR_STEPS, receipt);
      warnings.push(...missingTaskWarnings(sync));
    }
  }
  warnings.push(...await levelMovedPhase(stateDir, streamId, receipt, ctx.eventStore));
  return receiptResult(receipt, [...new Set(warnings)]);
}

/**
 * Settle one batch, or decide the deviations of a held batch.
 *
 * Before any effect, it refuses a malformed request, and a capsule that is invalid, not prepared,
 * unresolved, or without verification terms. Calls for one batch run one at a time in a process,
 * and the commit serializes them across processes. On a race, the caller gets the receipt that
 * `decideOnce` persisted. The call replays the segments that an earlier call of the batch committed.
 * Then it runs at most three attempts, and a read that changes before a commit starts the next one.
 *
 * The emitter-closure census does not read `decideOnce`, so an allowance row covers this append.
 */
export async function handleSettle(
  raw: Record<string, unknown>,
  stateDir: string,
  ctx: DispatchContext,
  deps: SettleDeps,
): Promise<ToolResult> {
  const subject = resolveSubjectStream(raw);
  if (!subject.ok) return invalid(subject.message);
  const { streamId } = subject;

  const batch = SharedStableIdSchema.safeParse(raw.batchId);
  if (!batch.success) {
    return invalid(
      'batchId is required and must be an id of letters, digits, dot, underscore, colon or ' +
        'hyphen. It names this batch: a retry reuses it, and a correction takes a new one',
    );
  }

  let submitted: ExarchosCapsuleV1 | undefined;
  if (raw.capsule !== undefined) {
    if (!isRecord(raw.capsule)) {
      return invalid('capsule must be the compiled capsule document');
    }
    const parsed = ExarchosCapsuleV1Schema.safeParse(raw.capsule);
    if (!parsed.success) {
      return refused(
        'CAPSULE_INVALID',
        'the submitted capsule does not satisfy the published capsule contract, so there are ' +
          `no terms to adjudicate against: ${parsed.error.issues
            .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
            .join('; ')}`,
      );
    }
    submitted = parsed.data;
  }

  let capsuleVersion: number;
  if (raw.capsuleVersion !== undefined) {
    const version = raw.capsuleVersion;
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
      return invalid('capsuleVersion must be a positive integer — the version prepare returned');
    }
    if (submitted !== undefined && submitted.identity.capsuleVersion !== version) {
      return invalid(
        `capsuleVersion ${version} and the submitted capsule's own version ` +
          `${submitted.identity.capsuleVersion} name different compilations`,
      );
    }
    capsuleVersion = version;
  } else if (submitted !== undefined) {
    capsuleVersion = submitted.identity.capsuleVersion;
  } else {
    return invalid(
      'capsuleVersion is required — the version prepare returned — so settlement can find the ' +
        'capsule this batch ran under',
    );
  }

  const decisions = readDecisions(raw.decisions);
  if (typeof decisions === 'string') return invalid(decisions);
  const deciding = raw.decisions !== undefined;
  if (deciding && decisions.length === 0) {
    return invalid('decisions must name at least one pending deviation');
  }
  if (deciding && (raw.claims !== undefined || raw.deviations !== undefined)) {
    return invalid(
      'a decision round carries decisions only: the claims and deviations it decides are the ' +
        'ones the batch was held with, read back from its record',
    );
  }
  const submittedClaims = deciding ? [] : readClaims(raw.claims);
  if (typeof submittedClaims === 'string') return invalid(submittedClaims);
  const submittedDeviations = deciding ? [] : readDeviations(raw.deviations);
  if (typeof submittedDeviations === 'string') return invalid(submittedDeviations);
  if (deciding && raw.critic !== undefined) {
    return invalid('a decision round carries decisions only: the critic claim it decides is the one the batch was held with');
  }
  const parsedCritic = deciding || raw.critic === undefined ? undefined : criticClaimOfRequest(raw.critic);
  if (typeof parsedCritic === 'string') return invalid(parsedCritic);
  const submittedCritic: CriticClaim | undefined = parsedCritic;
  if (deciding && raw.documents !== undefined) {
    return invalid('a decision round carries decisions only: the document claims it decides are the ones the batch was held with');
  }
  const parsedDocuments = deciding ? undefined : documentClaimsOfRequest(raw.documents);
  if (typeof parsedDocuments === 'string') return invalid(parsedDocuments);
  const submittedDocuments: readonly DocumentClaim[] | undefined = parsedDocuments;

  const round = deciding ? DECISION_ROUND : 0;
  const replay = (): Promise<ToolResult | undefined> => replaySettlement({
    ctx, deps, stateDir, streamId, capsuleVersion, batchId: batch.data, round,
    decisions, claims: submittedClaims, deviations: submittedDeviations, ...(submitted ? { submitted } : {}),
    ...(submittedCritic === undefined ? {} : { critic: submittedCritic }),
    ...(submittedDocuments === undefined ? {} : { documents: submittedDocuments }),
  });
  const existing = await replay();
  if (existing !== undefined) return existing;
  let namedAuthority: PreparedAuthority;
  let latestAuthority: PreparedAuthority;
  try {
    const rows = await ctx.eventStore.query(streamId);
    const record = preparedRecordOf(rows, capsuleVersion);
    if (record === undefined) return refused('CAPSULE_NOT_PREPARED', `No capsule v${capsuleVersion} was prepared for '${streamId}'.`);
    if (submitted !== undefined && capsuleDigest(submitted) !== record.record.capsuleDigest) {
      return refused('CAPSULE_DIGEST_MISMATCH', 'The submitted capsule differs from the recorded capsule.');
    }
    const named = selectPreparedAuthority(rows.filter(row => row.sequence <= record.sequence), streamId);
    const latest = selectPreparedAuthority(rows, streamId);
    if (named === undefined || latest === undefined) throw new Error('Missing prepared authority');
    namedAuthority = await loadPreparedCustody(named, deps.bundleStore ?? ctx.eventStore.bundleStore);
    latestAuthority = latest.identity === named.identity ? namedAuthority
      : await loadPreparedCustody(latest, deps.bundleStore ?? ctx.eventStore.bundleStore);
  } catch (error) {
    const winner = await replay();
    if (winner !== undefined) return winner;
    return refused('CAPSULE_UNRESOLVED', `Prepared custody is unavailable or invalid: ${String(error)}`);
  }
  const winner = await replay();
  if (winner !== undefined) return winner;
  const pinned = { ...namedAuthority, record: namedAuthority.selection.record, sequence: namedAuthority.selection.sequence };
  const capsule = pinned.capsule;
  const references = resolveCapsuleReferences(capsule, { definition: pinned.definition });
  if (!references.ok) {
    return refused(
      'CAPSULE_UNRESOLVED',
      'the prepared capsule does not resolve against its pinned definition, so its own terms ' +
        `cannot be applied: ${references.violations.map((v) => `${v.at}: ${v.message}`).join('; ')}`,
    );
  }

  const verificationTerms = capsule.settlementContract.taskVerification ?? {};
  const untermed = Object.keys(capsule.contracts.taskResults).filter(
    (taskId) => verificationTerms[taskId] === undefined,
  );
  if (untermed.length > 0) {
    return refused(
      'CAPSULE_UNRESOLVED',
      'the prepared capsule declares no verification terms for ' +
        `${untermed.map((taskId) => JSON.stringify(taskId)).join(', ')}, so their completion ` +
        'cannot be verified against it. Prepare again under a compiler that freezes them.',
    );
  }

  if (submittedCritic !== undefined && !compilerPolicy(capsule.provenance.compilerVersion).stages) {
    return refused(
      'CRITIC_UNSUPPORTED',
      `the capsule of compiler ${capsule.provenance.compilerVersion} has no critic stage, so it judges no critic claim. ` +
        'Nothing was recorded. Prepare the workflow under compiler 9 to settle a critic claim.',
    );
  }
  if (submittedCritic !== undefined && criticStageOf(capsule, submittedCritic.stageId) === undefined) {
    return invalid(`critic.stageId ${JSON.stringify(submittedCritic.stageId)} names no critic stage of the capsule`);
  }
  if (submittedDocuments !== undefined && !compilerPolicy(capsule.provenance.compilerVersion).workflowStages) {
    return refused(
      'STAGE_UNSUPPORTED',
      `the capsule of compiler ${capsule.provenance.compilerVersion} has no document stage, so it judges no document claim. ` +
        'Nothing was recorded. Prepare the workflow under compiler 10 to settle a document claim.',
    );
  }

  const precheck = await integrationPrecheck(capsule);
  if (precheck !== undefined) return precheck;

  const identity: SettledCapsuleIdentity = {
    workflowId: capsule.identity.workflowId,
    definitionVersion: capsule.identity.definitionVersion,
    designVersion: capsule.identity.designVersion,
    capsuleVersion: capsule.identity.capsuleVersion,
    batchId: batch.data,
  };
  const operationId = settlementClaimKey(streamId, identity, round);
  const requestDigest = deciding
    ? decisionDigestOf(streamId, identity, decisions)
    : requestDigestOf(streamId, identity, submittedClaims, submittedDeviations, submittedCritic, submittedDocuments);
  const batchLabel = `batch '${identity.batchId}' of capsule v${identity.capsuleVersion}`;

  return runExclusivePerOperation(operationId, async (): Promise<ToolResult> => {
    const cached = await replay();
    if (cached !== undefined) return cached;
    if (!deciding && submittedClaims.length === 0 && submittedCritic === undefined && submittedDocuments === undefined) {
      return claimlessBatch(batchLabel);
    }

    let claims: SettlementClaim[] = submittedClaims;
    let deviations: ProposedDeviation[] = submittedDeviations;
    let critic: CriticClaim | undefined = submittedCritic;
    let documents: readonly DocumentClaim[] | undefined = submittedDocuments;
    let heldOrigin: HeldOriginFence | undefined;
    if (deciding) {
      let held: HeldBatchLookup;
      if (compilerPolicy(capsule.provenance.compilerVersion).immutable) {
        try { held = await authenticatedHeldBatch(ctx, streamId, identity, deps.bundleStore ?? ctx.eventStore.bundleStore); }
        catch (error) { return (await replay()) ?? refused('CAPSULE_UNRESOLVED', `Held origin is unavailable or invalid: ${String(error)}`); }
      } else held = await heldBatch(ctx, streamId, identity, deps.bundleStore);
      if (held.kind === 'not-settled') {
        return refused(
          'BATCH_NOT_HELD',
          `${batchLabel} has not been settled, so there is nothing to decide. A decision ` +
            'follows a submission the settlement held for a deviation; submit the batch first.',
        );
      }
      if (held.kind === 'not-held') {
        return refused(
          'BATCH_NOT_HELD',
          `${batchLabel} is ${held.outcome}, not held, so there is no deviation to decide. ` +
            `The call after \`${held.outcome}\`: ${SETTLEMENT_OUTCOME_RULES[held.outcome].next}.`,
        );
      }
      claims = held.claims;
      deviations = held.deviations;
      critic = held.critic;
      documents = held.documents;
      heldOrigin = held.recheck;
      const pending = new Map(pendingDeviationsOf(identity, deviations).map((p) => [p.deviationId, p]));
      const unknown = decisions.filter((decision) => !pending.has(decision.deviationId));
      if (unknown.length > 0) {
        return invalid(
          `decisions name no pending deviation of ${batchLabel}: ` +
            `${unknown.map((decision) => JSON.stringify(decision.deviationId)).join(', ')}. ` +
            "The held receipt's pendingDeviations lists the ids a decision can answer.",
        );
      }
      const undecided = [...pending.keys()].filter(
        (deviationId) => !decisions.some((decision) => decision.deviationId === deviationId),
      );
      if (undecided.length > 0) {
        return refused(
          'DECISION_INCOMPLETE',
          `${batchLabel} waits on ${pending.size} deviation(s) and the decision answers ` +
            `${decisions.length}; undecided: ${undecided.map((id) => JSON.stringify(id)).join(', ')}. ` +
            'A decision covers every pending deviation; decide them together.',
        );
      }
    }
    const decidedOf = new Map(decisions.map((decision) => [decision.deviationId, decision.decision]));
    const decided = (deviation: ProposedDeviation): 'accepted' | 'rejected' | undefined =>
      decidedOf.get(deviationIdOf(identity, deviation));

    if (compilerPolicy(capsule.provenance.compilerVersion).immutable) {
      const shape = adjudicateSettlement(capsule, claims, deviations, { evidenceResolves: () => true });
      const invalidShape = shape.findings.filter(finding => ['unknown-task', 'duplicate-claim', 'undeclared-result-shape',
        'missing-field', 'field-type-mismatch', 'undeclared-field'].includes(finding.kind));
      if (invalidShape.length > 0) return invalid(invalidShape.map(finding => `${finding.at}: ${finding.message}`).join('; '));
    }

    const reads = { pinnedSequence: pinned.sequence, cited: claims.flatMap((claim) => claim.evidence) };
    const observations = compilerPolicy(capsule.provenance.compilerVersion).immutable ? new Map<string, ClaimedTree>()
      : await observeClaimedTrees(ctx, capsule, claims);
    const documentObservations: ReadonlyMap<string, DocumentObservation> | undefined = documents === undefined ? undefined
      : await observeBatchDocuments(capsule, documents, processObservationalGitPath());
    let inputs: SettlementInputs = { capsule, claims, deviations, decided, round, evidenceChecks: new Map(), observations,
      ...(critic === undefined ? {} : { critic }),
      ...(documents === undefined || documentObservations === undefined ? {} : { documents, documentObservations }) };
    if (deviations.some((deviation) => deviation.affectedTasks !== undefined)) {
      const standing = await planStandingLookup(ctx, streamId);
      if (standing.ok) inputs = { ...inputs, planStanding: standing.standingOf };
      else if (!deciding) return standing.error;
    }

    const call: SettlementCall = {
      ctx,
      stateDir,
      deps,
      streamId,
      identity,
      workflowType: pinned.record.workflowType,
      pinnedDefinition: pinned.definition,
      namedAuthority,
      latestAuthority,
      operationId,
      requestDigest,
      batchLabel,
      decisions,
      verificationTerms,
      reads,
      runs: new Map(),
      recoveredInputs: new Map(),
      standingProofs: new Map(),
      ...(heldOrigin === undefined ? {} : { heldOrigin }),
      inputs,
    };
    const replayRefusal = await replayCommittedSegments(call);
    if (replayRefusal !== undefined) {
      return compilerPolicy(capsule.provenance.compilerVersion).immutable ? (await replay()) ?? replayRefusal : replayRefusal;
    }
    if (compilerPolicy(capsule.provenance.compilerVersion).immutable) {
      try { await acceptedStandingFor(call, await ctx.eventStore.query(streamId)); }
      catch (error) {
        if (!(error instanceof SettlementStandingCorrupt)) throw error;
        return (await replay()) ?? refused('SEGMENT_INPUT_REFUSED', error.message);
      }
      call.inputs = { ...call.inputs, observations: await observeClaimedTrees(ctx, capsule,
        claims.filter(claim => !call.runs.has(claim.taskId) && !call.recoveredInputs.has(claim.taskId)
          && !call.inputs.acceptedStanding?.has(claim.taskId))) };
    }
    for (let attempt = 1; attempt <= MAX_SETTLE_ATTEMPTS; attempt += 1) {
      try {
        const result = await settleAttempt(call);
        if (!result.success && compilerPolicy(capsule.provenance.compilerVersion).immutable) {
          return (await replay()) ?? result;
        }
        return result;
      } catch (error) {
        if (error instanceof SettlementStandingCorrupt) return (await replay()) ?? refused('SEGMENT_INPUT_REFUSED', error.message);
        if (!(error instanceof SettlementReadsChanged)) throw error;
        const cached = await replay();
        if (cached !== undefined) return cached;
        if (attempt === MAX_SETTLE_ATTEMPTS) break;
        try {
          const latest = selectPreparedAuthority(await ctx.eventStore.query(streamId), streamId);
          if (latest === undefined) throw new Error('Missing latest prepared authority');
          call.latestAuthority = await loadPreparedCustody(latest, deps.bundleStore ?? ctx.eventStore.bundleStore);
        } catch (custodyError) {
          const winner = await replay();
          if (winner !== undefined) return winner;
          return refused('CAPSULE_UNRESOLVED', `Prepared custody is unavailable or invalid: ${String(custodyError)}`);
        }
        const winner = await replay();
        if (winner !== undefined) return winner;
      }
    }
    return readsKeptChanging(batchLabel);
  });
}
