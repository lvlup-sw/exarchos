/**
 * The reads that decide a settlement verdict, as pure folds over the rows of a stream.
 *
 * `settlementFactsOf` takes the facts of one batch from the rows. The facts are the completed
 * tasks and their trees, the revisions after the prepared record and the records of the cited evidence.
 * `judgeSettlement` judges the batch from those facts and from the runs of its segments.
 * Both functions are synchronous, so a write transaction can fold its own rows and judge again.
 *
 * The module also holds the type of a segment run and the classes of a halt. It imports nothing
 * from the settle handler.
 */

import { createHash } from 'node:crypto';
import type { SettledCapsuleIdentity } from './types.js';
import type { TaskVerificationCoordinateSchema } from '../../contract/capsule/exarchos-capsule.js';
import type { z } from 'zod';
import { taskGraphOrder } from './dag-scheduler.js';
import type { resolveTaskStanding } from './task-standing.js';
import type { ExarchosCapsuleV1 } from '../../contract/capsule/exarchos-capsule.js';
import { canonicalJson } from '../../contract/request-context.js';
import type { AdmissionEvidenceRecorded } from '../../events/schemas.js';
import type { ToolResult } from '../../format.js';
import type { TASK_COMPLETION } from '../../runbooks/definitions.js';
import type { IntentReceipt } from '../execute/types.js';
import { gateEvidenceRecordsOf, ladderRequirementId } from '../gates/durable-gate-producer.js';
import { revisedTasksAfter } from '../prepare/design-version.js';
import {
  acceptedMaterialDeviations,
  adjudicateSettlement,
  outcomeVerifies,
  SETTLEMENT_OUTCOME_RULES,
  type AdjudicationContext,
  type IntegrationFailure,
  type ProposedDeviation,
  type SettlementClaim,
  type SettlementEvidence,
  type SettlementVerdict,
  type TaskStanding,
  type TaskVerificationOutcome,
  verificationRuns,
} from './adjudicate.js';
import { claimScopeOf, completionTreeOf, type ClaimedTree } from './settle-scope.js';
import type { SettlementVerificationTrace } from './types.js';
import { compilerPolicy } from '../../contract/capsule/compiler-policy.js';
import type { CriticClaim, CriticSegmentOutcome } from './critic.js';
import type { DocumentClaim, DocumentObservation } from './document-stage.js';
import type { SettledStage } from './types.js';

/** Authenticated custody and exact row/claim recheck retained for the final settlement fence. */
export type StandingProof = Extract<Awaited<ReturnType<typeof resolveTaskStanding>>, { kind: 'accepted' | 'provisional' }>['proof'];

/** A leaf of the task-completion runbook, as the runbook names it. */
type TaskCompletionLeaf = (typeof TASK_COMPLETION)['steps'][number]['action'];

/**
 * The class of each leaf of the task-completion runbook. A `gate` leaf judges the work of the task.
 * The `completion` leaf records the result after the gates, so its halt is not a verdict about
 * the work. The record is exhaustive, so a new leaf without a class does not compile.
 */
export const TASK_COMPLETION_LEAF_CLASSES: Readonly<Record<TaskCompletionLeaf, 'gate' | 'completion'>> = {
  check_contract_drift: 'gate',
  check_mock_boundary: 'gate',
  check_integration_suite: 'gate',
  check_static_analysis: 'gate',
  task_complete: 'completion',
};

/** Whether an action is a leaf of the task-completion runbook. */
function isTaskCompletionLeaf(action: string): action is TaskCompletionLeaf {
  return Object.hasOwn(TASK_COMPLETION_LEAF_CLASSES, action);
}

/**
 * The gate leaves of earlier task-completion runbooks. A stored receipt can name one as its failed leaf.
 * The source-revert kill probe was such a leaf until its retirement on 2026-11-25.
 */
const RETIRED_TASK_COMPLETION_GATE_LEAVES: ReadonlySet<string> = new Set(['check_test_adequacy']);

/**
 * Whether the halt of a segment is a gate verdict about the work of its task. It is a verdict
 * when a gate leaf stopped the segment and the leaf kept its contract. A retired gate leaf of a stored
 * receipt is also a gate leaf. A halt at the completion leaf, at a leaf that the runbook does not name,
 * or on a broken contract is not a verdict.
 */
export function haltIsGateVerdict(receipt: IntentReceipt): boolean {
  if (receipt.failure?.code === 'INTENT_EMISSION_CONTRACT_VIOLATED') return false;
  const leaf = receipt.failedLeaf;
  if (leaf === undefined) return false;
  if (RETIRED_TASK_COMPLETION_GATE_LEAVES.has(leaf)) return true;
  return isTaskCompletionLeaf(leaf) && TASK_COMPLETION_LEAF_CLASSES[leaf] === 'gate';
}

/**
 * The verification of one task. A `refused` run is not an answer about the task, so the call
 * records no verdict. `halted` says that the segment ran and halted, so the stream can hold the
 * completion of the task. `treeCommit` is the head that the static-analysis row of a verified segment names.
 * It goes into the bundle trace and not into the receipt trace.
 */
export type VerificationRun =
  | {
      readonly kind: 'ran';
      readonly outcome: TaskVerificationOutcome;
      readonly trace: SettlementVerificationTrace;
      readonly treeCommit?: string;
      readonly coordinate?: z.infer<typeof TaskVerificationCoordinateSchema>;
    }
  | { readonly kind: 'refused'; readonly result: ToolResult; readonly halted: boolean };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The tasks that a stream shows complete, and the tree that the latest completion row of each task names. */
export interface CompletedTasks {
  readonly ids: Set<string>;
  /** The lexical tree of each completed task, from its latest completion row that names a tree. */
  readonly trees: Map<string, string>;
}

/**
 * The tasks a stream already shows complete, read from the rows themselves, and the tree of each.
 * The tree comes from the raw row, because a parse of the row schema drops `worktreePath`.
 * The fold compares no file, so it stays pure.
 */
export function completedTasksOf(events: readonly { readonly type: string; readonly data?: unknown }[]): CompletedTasks {
  const ids = new Set<string>();
  const trees = new Map<string, string>();
  for (const event of events) {
    if (event.type !== 'task.completed' || !isRecord(event.data)) continue;
    const taskId = event.data.taskId;
    if (typeof taskId !== 'string') continue;
    ids.add(taskId);
    const tree = completionTreeOf(event.data);
    if (tree !== undefined) trees.set(taskId, tree);
  }
  return { ids, trees };
}

/**
 * The tasks that a verified round finds complete on the stream.
 * They are the required tasks of the capsule and the accepted tasks of the batch that `completed` holds.
 * The round brings the state document level for each of them.
 * A required task in the list needs no claim. The list is sorted, and it holds each task once.
 */
export function recordedCompleteTasks(
  capsule: ExarchosCapsuleV1,
  acceptedTasks: readonly string[],
  completed: ReadonlySet<string>,
): string[] {
  const candidates = new Set([...capsule.settlementContract.requiredResults, ...acceptedTasks]);
  return [...candidates].filter((taskId) => completed.has(taskId)).sort();
}

/** The evidence key of a citation: the kind and the reference together. */
function evidenceKey(evidence: SettlementEvidence): string {
  return `${evidence.kind}\u0000${evidence.ref}`;
}

/** The record of one cited evidence reference. `key` is the evidence key of the citation. */
export interface CitedRecord {
  readonly key: string;
  readonly record: AdmissionEvidenceRecorded;
}

/**
 * The blob check of one cited record, as the call made it before it judged. `record` is the record
 * that the check read. `intact` says that each blob that the record names resolves.
 */
export interface EvidenceCheck {
  readonly record: AdmissionEvidenceRecorded;
  readonly intact: boolean;
}

/** The facts of one batch that the fold takes from the rows of its stream. */
export interface SettlementFacts {
  /** The tasks that a `task.completed` row names. */
  readonly completed: ReadonlySet<string>;
  /** The lexical tree of each completed task, from its latest completion row that names a tree. */
  readonly completedTrees: ReadonlyMap<string, string>;
  /** Each task that a revision after the prepared record names, with the next version of the latest such revision. */
  readonly revisions: ReadonlyMap<string, number>;
  /**
   * The record of each cited reference, by evidence key. A reference has a record when a gate row holds its
   * evidence id under the ladder requirement of the cited kind. The rows that no claim cites are not facts.
   */
  readonly cited: ReadonlyMap<string, CitedRecord>;
}

/**
 * The facts of one batch, folded from the rows of its stream. `rows` is the whole stream in commit
 * order, after the event migration, and it can hold rows of any type.
 *
 * `pinnedSequence` is the sequence of the prepared record of the capsule. `cited` holds the evidence
 * references that the claims carry. A revision row that its schema refuses throws.
 */
export function settlementFactsOf(
  rows: readonly { readonly type: string; readonly sequence: number; readonly data?: unknown }[],
  reads: { readonly pinnedSequence: number; readonly cited: readonly SettlementEvidence[] },
): SettlementFacts {
  const { ids: completed, trees: completedTrees } = completedTasksOf(rows);
  const revisions = revisedTasksAfter(rows, reads.pinnedSequence);
  const cited = new Map<string, CitedRecord>();
  if (reads.cited.length > 0) {
    const recorded = gateEvidenceRecordsOf(rows);
    for (const evidence of reads.cited) {
      const record = recorded.get(evidence.ref);
      if (record === undefined || record.evidence.requirementId !== ladderRequirementId(evidence.kind)) continue;
      const key = evidenceKey(evidence);
      cited.set(key, { key, record });
    }
  }
  return { completed, completedTrees, revisions, cited };
}

/** What stays fixed for one attempt of a settlement call. */
export interface SettlementInputs {
  readonly capsule: ExarchosCapsuleV1;
  readonly claims: readonly SettlementClaim[];
  readonly deviations: readonly ProposedDeviation[];
  /** The decision for each deviation. It returns undefined for a deviation that no decision answers. */
  readonly decided: NonNullable<AdjudicationContext['decided']>;
  /** The round of the call: 0 for the round that submits the batch, 1 for the decision round. */
  readonly round: 0 | 1;
  /**
   * How a task stands in the plan, read before the commit. It is absent when no deviation names a task.
   * On the decision round, it is also absent when the plan does not resolve.
   */
  readonly planStanding?: (taskId: string) => TaskStanding;
  /** Membership of the latest approved plan, read from authenticated custody. */
  readonly approvedPlanTasks?: ReadonlySet<string>;
  /** The blob checks of the cited records, by evidence key. */
  readonly evidenceChecks: ReadonlyMap<string, EvidenceCheck>;
  /**
   * The claimed worktree of each completed claim that settle observed, by task. Settle observes a claim
   * once per call, before the first attempt, when the capsule pins a scope and the task a base commit.
   */
  readonly observations?: ReadonlyMap<string, ClaimedTree>;
  /** Authenticated proofs remain available for the final transaction fence. */
  readonly acceptedStanding?: ReadonlyMap<string, StandingProof>;
  /**
   * The failure of the integration tip of a compiler 8-vcs settlement, which the integration gate set before the commit.
   * The final pass reads it, so the commit judges again with the same input.
   */
  readonly integrationFailure?: IntegrationFailure;
  /** The critic claim of the batch. The adjudication judges it on each pass. */
  readonly critic?: CriticClaim;
  /**
   * The integration tip that the integration gate observed, with the evidence of its suite run when the suite ran.
   * The final pass judges the critic claim at this tip, and the boundary reads the suite evidence.
   */
  readonly integrationObserved?: IntegrationObservedTip;
  /** The critic segment that settle ran at the observed tip. The final pass judges the critic claim with it. */
  readonly criticSegment?: CriticSegmentOutcome;
  /** The document claims of the batch. The adjudication judges them on each pass. */
  readonly documents?: readonly DocumentClaim[];
  /** The tree observation of each claimed document head, by stage id. The integration gate refreshes them against the tip it judged. */
  readonly documentObservations?: ReadonlyMap<string, DocumentObservation>;
}

/** The integration tip that one gate observed. `suiteEvidenceDigest` is present only when a resolved suite ran for the tip. */
export interface IntegrationObservedTip {
  readonly ref: string;
  readonly tip: string;
  readonly suiteEvidenceDigest?: string;
}

/** The synthesis boundary that one judgement reached, with the integration terms that prove it. */
export interface SynthesisBoundary {
  readonly stepId: string;
  readonly ref: string;
  readonly tip: string;
  readonly suiteEvidenceDigest: string;
}

/** The judgement of one batch from one read of its stream. */
export interface SettlementJudgement {
  /** The final verdict when verification runs, and the verdict of the shape pass when it does not. */
  readonly verdict: SettlementVerdict;
  /** Whether the shape pass lets verification run. */
  readonly verifies: boolean;
  /**
   * The verification outcome of each task that the final pass reads. When verification does not run,
   * it holds only the runs that the call made before a read changed.
   */
  readonly outcomes: ReadonlyMap<string, TaskVerificationOutcome>;
  /**
   * The traces in the order of the receipt. First come the complete tasks with no run, sorted. Then
   * come the runs in their order. When verification does not run, only the runs give traces.
   */
  readonly traces: readonly SettlementVerificationTrace[];
  /** The tasks that the judgement settles as already complete, sorted. */
  readonly alreadyComplete: readonly string[];
  /** The accepted tasks with no run and no completion row, in the order of the accepted tasks. Each needs a segment. */
  readonly needsSegment: readonly string[];
  /** The cited records whose blob check is not in the inputs, or that changed after the check. */
  readonly needsEvidenceCheck: readonly CitedRecord[];
  /** The accepted material deviations that name no finished task. A decision round records one design revision for them. */
  readonly revising: readonly ProposedDeviation[];
  /** The result of the first refused run, in run order, whose task the facts do not show complete. */
  readonly refusal?: ToolResult;
  /** The synthesis boundary, when the capsule has a boundary stage and the final pass reaches it. */
  readonly boundary?: SynthesisBoundary;
  /** The single-agent, verify and document stages that the final pass judged, in stage order. */
  readonly judgedStages?: readonly SettledStage[];
}

/** The task ids of the capsule graph that are accepted, from standing or from this verdict. */
function acceptedTaskIds(inputs: SettlementInputs, verdict: SettlementVerdict): ReadonlySet<string> {
  return new Set([...(inputs.acceptedStanding?.keys() ?? []), ...verdict.acceptedTasks]);
}

/**
 * The single-agent, verify and document stages that a final verdict judged, in stage order.
 * A verdict whose outcome does not move the phase judges no stage, unless each unresolved entry of a corrective verdict names a stage.
 * This is the rule of the phase decision. Thus a refused, held or task-corrective batch sets no stage fact in the workflow-state fold.
 *
 * A single-agent stage holds when its one task is accepted. A verify stage holds when each capsule task is accepted,
 * the integration ref contains each accepted head and the suite passed at the tip. No claim judges it.
 * A document stage holds when the verdict accepted its document claim.
 */
function judgedStagesOf(inputs: SettlementInputs, verdict: SettlementVerdict): SettledStage[] {
  const stageIds = new Set((inputs.capsule.graph.stages ?? []).map(stage => stage.stageId));
  const stagesOnly = verdict.outcome === 'corrective-capsule' && verdict.unresolved.length > 0
    && verdict.unresolved.every(entry => stageIds.has(entry.taskId));
  if (!SETTLEMENT_OUTCOME_RULES[verdict.outcome].movesPhase && !stagesOnly) return [];
  const accepted = acceptedTaskIds(inputs, verdict);
  const allAccepted = inputs.capsule.graph.tasks.every(task => accepted.has(task.taskId));
  const observed = inputs.integrationObserved;
  const documents = new Map((verdict.documents ?? []).map(document => [document.stageId, document]));
  return (inputs.capsule.graph.stages ?? []).flatMap((stage): SettledStage[] => {
    if (stage.kind === 'single-agent') {
      const task = inputs.capsule.graph.tasks.find(candidate => candidate.stage?.stepId === stage.stepId);
      return task !== undefined && accepted.has(task.taskId) ? [{ kind: 'single-agent', stepId: stage.stepId, taskId: task.taskId }] : [];
    }
    if (stage.kind === 'verify') {
      if (!allAccepted || inputs.integrationFailure !== undefined || observed?.suiteEvidenceDigest === undefined) return [];
      return [{ kind: 'verify', stepId: stage.stepId, tip: observed.tip, suiteEvidenceDigest: observed.suiteEvidenceDigest }];
    }
    if (stage.kind === 'document') {
      const document = documents.get(stage.stageId);
      return document === undefined ? []
        : [{ kind: 'document', stepId: stage.stepId, fact: document.fact, head: document.head, paths: [...document.paths] }];
    }
    return [];
  });
}

/**
 * The synthesis boundary of a final verdict, or undefined. The boundary holds when each task of the capsule graph is accepted,
 * from standing or from this verdict, and the verdict leaves nothing unresolved. The integration ref must contain each accepted head,
 * and the suite must pass at its tip. When the capsule has a critic stage, the critic must approve at that same tip.
 */
function boundaryOf(inputs: SettlementInputs, verdict: SettlementVerdict): SynthesisBoundary | undefined {
  const stage = inputs.capsule.graph.stages?.find(candidate => candidate.kind === 'boundary');
  const observed = inputs.integrationObserved;
  if (stage === undefined || observed?.suiteEvidenceDigest === undefined || inputs.integrationFailure !== undefined) return undefined;
  if (!outcomeVerifies(verdict.outcome) || verdict.unresolved.length > 0) return undefined;
  const hasCritic = inputs.capsule.graph.stages?.some(candidate => candidate.kind === 'critic') === true;
  if (hasCritic && (verdict.critic?.verdict !== 'APPROVED' || verdict.critic.tip !== observed.tip)) return undefined;
  const accepted = acceptedTaskIds(inputs, verdict);
  if (!inputs.capsule.graph.tasks.every(task => accepted.has(task.taskId))) return undefined;
  return { stepId: stage.stepId, ref: observed.ref, tip: observed.tip, suiteEvidenceDigest: observed.suiteEvidenceDigest };
}

/**
 * Typed membership comes from the latest approved plan, and authenticated accepted proofs give completion.
 * A legacy submission uses the projected plan. A legacy decision treats every task without completion as pending.
 */
function roundStanding(
  inputs: SettlementInputs,
  completed: ReadonlySet<string>,
): ((taskId: string) => TaskStanding) | undefined {
  const approved = inputs.approvedPlanTasks;
  if (approved !== undefined) {
    return taskId => {
      if (!approved.has(taskId)) return { kind: 'unknown' };
      return completed.has(taskId) ? { kind: 'finished' } : { kind: 'pending' };
    };
  }
  const plan = inputs.planStanding;
  if (inputs.round === 0) {
    if (plan === undefined) return undefined;
    return (taskId) => (completed.has(taskId) ? { kind: 'finished' } : plan(taskId));
  }
  return (taskId) =>
    completed.has(taskId) || plan?.(taskId).kind === 'finished' ? { kind: 'finished' } : { kind: 'pending' };
}

/**
 * How the scope rules judge the claimed worktree of a task, or undefined when the capsule pins no scope.
 * The rules judge only an observed claim whose task the facts do not show complete, and whose task terms hold a base commit.
 * Thus a removed worktree of a complete task gives no finding. The commit judges again with the facts of its own rows.
 */
function claimScopeJudge(
  inputs: SettlementInputs,
  facts: SettlementFacts,
): NonNullable<AdjudicationContext['claimScope']> | undefined {
  const scope = inputs.capsule.settlementContract.scope;
  const observations = inputs.observations;
  if (scope === undefined || observations === undefined) return undefined;
  const terms = inputs.capsule.settlementContract.taskVerification ?? {};
  return (taskId) => {
    const task = terms[taskId];
    const completed = compilerPolicy(inputs.capsule.provenance.compilerVersion).immutable
      ? inputs.acceptedStanding?.has(taskId) === true : facts.completed.has(taskId);
    if (completed || task?.baseCommit === undefined) return undefined;
    return claimScopeOf(
      taskId,
      { scope, baseRef: task.baseRef, baseCommit: task.baseCommit },
      observations,
      facts.completedTrees,
    );
  };
}

/** Whether a run halted: a refused run that ran and halted, or a run whose gate verdict failed. */
function runHalted(run: VerificationRun): boolean {
  return run.kind === 'refused' ? run.halted : run.outcome.kind === 'failed';
}

/** The outcomes, the traces and the already-complete tasks of one judgement, in the order of the receipt. */
interface JudgedTraces {
  readonly outcomes: Map<string, TaskVerificationOutcome>;
  readonly traces: SettlementVerificationTrace[];
  readonly alreadyComplete: string[];
}

/**
 * The traces of the complete tasks with no run, then the traces of the runs in their order.
 * A run that halted or failed on a task that the facts show complete is already complete.
 * A refused run of a task that is not complete gives no trace.
 */
function judgedTraces(
  complete: readonly string[],
  runs: ReadonlyMap<string, VerificationRun>,
  completed: ReadonlySet<string>,
): JudgedTraces {
  const judged: JudgedTraces = { outcomes: new Map(), traces: [], alreadyComplete: [] };
  const settleComplete = (taskId: string): void => {
    judged.outcomes.set(taskId, { kind: 'already-complete' });
    judged.traces.push({ taskId, outcome: 'already-complete' });
    judged.alreadyComplete.push(taskId);
  };
  for (const taskId of complete) settleComplete(taskId);
  for (const [taskId, run] of runs) {
    if (runHalted(run) && completed.has(taskId)) {
      settleComplete(taskId);
      continue;
    }
    if (run.kind === 'refused') continue;
    judged.outcomes.set(taskId, run.outcome);
    judged.traces.push(run.trace);
  }
  return judged;
}

/**
 * Judges one batch from the facts of one read and from the runs of its segments. The function is
 * pure, so each read of the stream gets the same judgement from the same facts.
 *
 * A run that verified keeps `verified`, also when another writer stored the completion. A task whose
 * run halted or failed is already complete when the facts show it complete. So is a task whose claim
 * reports a status, because adjudication accepts such a claim when the task is complete.
 * A judgement that does not verify still gives the traces of the runs that the call made before a read changed.
 * A judgement that names a needed segment or a needed evidence check is not final.
 *
 * The standing of a task that a deviation names takes its completion from the facts, so the commit compares it too.
 * So do the scope rules, which also read the completed trees of the facts.
 */
export function judgeSettlement(
  inputs: SettlementInputs,
  facts: SettlementFacts,
  runs: ReadonlyMap<string, VerificationRun>,
): SettlementJudgement {
  const { capsule, claims, deviations, decided } = inputs;
  if (compilerPolicy(capsule.provenance.compilerVersion).immutable) {
    runs = new Map(taskGraphOrder(capsule.graph.tasks.map(task => task.taskId), capsule.graph.dependencies)
      .flatMap(taskId => { const run = runs.get(taskId); return run === undefined ? [] : [[taskId, run] satisfies [string, VerificationRun]]; }));
  }
  const completed = compilerPolicy(capsule.provenance.compilerVersion).immutable
    ? new Set([...(inputs.acceptedStanding?.keys() ?? [])].filter(taskId => !runs.has(taskId))) : facts.completed;
  const checkedIntact = (cited: CitedRecord): boolean | undefined => {
    const check = inputs.evidenceChecks.get(cited.key);
    if (check === undefined || canonicalJson(check.record) !== canonicalJson(cited.record)) return undefined;
    return check.intact;
  };
  const taskStanding = roundStanding(inputs, completed);
  const claimScope = claimScopeJudge(inputs, facts);
  const context: AdjudicationContext = {
    evidenceResolves: (evidence) => {
      const cited = facts.cited.get(evidenceKey(evidence));
      return cited !== undefined && checkedIntact(cited) === true;
    },
    ...(inputs.round === 0 ? {} : { decided }),
    ...(inputs.critic === undefined ? {} : { critic: inputs.critic }),
    ...(inputs.documents === undefined ? {} : { documents: inputs.documents }),
    supersedingDesignVersion: (taskId) => facts.revisions.get(taskId),
    taskComplete: (taskId) => completed.has(taskId),
    ...(taskStanding !== undefined ? { taskStanding } : {}),
    ...(claimScope !== undefined ? { claimScope } : {}),
  };

  const needsEvidenceCheck = [...facts.cited.values()].filter((cited) => checkedIntact(cited) === undefined);
  const revising = acceptedMaterialDeviations(capsule, deviations, decided, taskStanding);
  let refusal: ToolResult | undefined;
  for (const [taskId, run] of runs) {
    if (run.kind === 'refused' && !(run.halted && completed.has(taskId))) {
      refusal = run.result;
      break;
    }
  }
  const refused = refusal !== undefined ? { refusal } : {};

  const shape = adjudicateSettlement(capsule, claims, deviations, context);
  if (!verificationRuns(shape.findings)) {
    const ran = judgedTraces([], runs, completed);
    return {
      verdict: shape,
      verifies: false,
      outcomes: ran.outcomes,
      traces: ran.traces,
      alreadyComplete: [...ran.alreadyComplete].sort(),
      needsSegment: [],
      needsEvidenceCheck,
      revising,
      ...refused,
    };
  }

  const complete = recordedCompleteTasks(capsule, shape.acceptedTasks, completed).filter(
    (taskId) => !runs.has(taskId),
  );
  const { outcomes, traces, alreadyComplete } = judgedTraces(complete, runs, completed);
  const terms = capsule.settlementContract.taskVerification ?? {};
  const needsSegment = shape.acceptedTasks.filter(
    (taskId) => !runs.has(taskId) && !completed.has(taskId) && terms[taskId] !== undefined,
  );
  const verdict = adjudicateSettlement(capsule, claims, deviations, { ...context, verification: outcomes,
    ...(inputs.integrationFailure === undefined ? {} : { integrationFailure: inputs.integrationFailure }),
    ...(inputs.integrationObserved === undefined ? {} : { criticTip: inputs.integrationObserved.tip }),
    ...(inputs.criticSegment === undefined ? {} : { criticSegment: inputs.criticSegment }),
    ...(inputs.documentObservations === undefined ? {} : { documentObservations: inputs.documentObservations }) });
  const boundary = boundaryOf(inputs, verdict);
  const judgedStages = compilerPolicy(capsule.provenance.compilerVersion).workflowStages ? judgedStagesOf(inputs, verdict) : [];
  return {
    verdict,
    ...(boundary === undefined ? {} : { boundary }),
    ...(judgedStages.length === 0 ? {} : { judgedStages }),
    verifies: true,
    outcomes,
    traces,
    alreadyComplete: [...alreadyComplete].sort(),
    needsSegment,
    needsEvidenceCheck,
    revising,
    ...refused,
  };
}

/**
 * The part of a judgement that the record holds, as canonical JSON. Two judgements with one key
 * record the same verdict, the same verification outcomes and the same revision.
 *
 * The key holds the outcome, the accepted and unresolved tasks, the findings and the rationales. It
 * also holds the decision count, the outcome of each task, the revising deviations, the critic verdict, the boundary and the judged stages. It holds no
 * bundle byte and no bundle reference, because the bundle holds the time of the settlement.
 */
export function judgementKey(judgement: SettlementJudgement): string {
  const { verdict } = judgement;
  return canonicalJson({
    outcome: verdict.outcome,
    acceptedTasks: verdict.acceptedTasks,
    unresolved: verdict.unresolved,
    findings: verdict.findings,
    rationales: verdict.rationales,
    decisions: verdict.adjudicated.decisions,
    outcomes: [...judgement.outcomes],
    revising: judgement.revising,
    ...(judgement.verdict.critic === undefined ? {} : { critic: judgement.verdict.critic }),
    ...(judgement.boundary === undefined ? {} : { boundary: judgement.boundary }),
    ...(judgement.judgedStages === undefined ? {} : { judgedStages: judgement.judgedStages }),
    ...(judgement.verdict.documents === undefined ? {} : { documents: judgement.verdict.documents }),
  });
}

/**
 * The operation claim of one settlement. It covers only the subject and the
 * settlement key `(capsuleVersion, batchId)` of one workflow.
 *
 * The rest of the capsule identity goes in the request digest. So a reuse of
 * the key with different terms meets the persisted claim and is refused. The
 * decision round adds its round number to get its own claim.
 */
export function settlementClaimKey(streamId: string, identity: SettledCapsuleIdentity, round = 0): string {
  const key = canonicalJson({
    streamId,
    workflowId: identity.workflowId,
    capsuleVersion: identity.capsuleVersion,
    batchId: identity.batchId,
    ...(round > 0 ? { round } : {}),
  });
  return `settle:${createHash('sha256').update(key, 'utf8').digest('hex')}`;
}

/**
 * The operation for the verification segment of one task, derived from the
 * settlement claim key and the task. After a crash, a resubmission reaches the
 * committed segments through their claims and runs only the rest. The hash
 * keeps the id inside the executor length bound.
 */
export function verificationOperationId(operationId: string, taskId: string): string {
  return `settle-task:${createHash('sha256').update(`${operationId}\u0000${taskId}`, 'utf8').digest('hex')}`;
}
