/**
 * Input and receipt types for `settle`. It takes a compiled capsule and one batch of claims, not a
 * workflow id. The capsule carries the terms that compile time pinned. The receipt returns on every
 * outcome, a refusal included, because a refused batch tells the caller which claim to fix.
 */

import type { InvariantEvidence } from '../../contract/capsule/invariant-policy.js';
import type { BundleRefV1 } from '../../events/bundle/digest-references.js';
import type { HarnessId, SettlementExecutor } from '../../events/schemas.js';
import type { GateAdvisorySkip } from '../gates/gate-utils.js';

/** The verdict of one stage edge. An empty list means the stage did not move. */
export interface EdgeVerdict {
  readonly transitionId: string;
  readonly to: string;
  readonly verdict: 'allow' | 'deny' | 'indeterminate';
  readonly falseFacts: readonly string[];
}
import type { SettlementFinding, SettlementCensus, SettlementOutcome, UnresolvedTask } from './adjudicate.js';

/** The settlement key: which compilation, and which batch of it. */
export interface SettledCapsuleIdentity {
  readonly workflowId: string;
  readonly definitionVersion: string;
  readonly designVersion: string;
  readonly capsuleVersion: number;
  readonly batchId: string;
}

/**
 * A mark on the verification trace of a task. It names a gate whose `gate.executed` row in the segment does not
 * rest on each check that applies.
 * - `degraded`: the gate gave a verdict, and each advisory check in `advisorySkips` gave none.
 * - `skipped`: the gate gave no verdict, and the segment continued. `discriminant` and `reason` name the cause.
 */
export type SettlementTraceQualifier =
  | { readonly gate: string; readonly mark: 'degraded'; readonly advisorySkips: readonly GateAdvisorySkip[] }
  | { readonly gate: string; readonly mark: 'skipped'; readonly discriminant?: string; readonly reason?: string };

/**
 * How settlement read the completion of one task. A task has a trace when the shape pass accepts
 * its claim, or when the capsule requires it and the stream already shows it complete.
 *
 * `operationId` names the task-completion segment. Its `orchestrate.intent_executed` row holds the
 * receipt, and `remit export` reads it. It is absent under `already-complete`, because the stream
 * holds the completion of the task.
 *
 * `bundleRefs` is the run bundle of a segment that committed a record.
 * `qualifiers` comes from the gate rows of the segment, and it is absent when no row carries a mark.
 * The receipt holds it. The settlement bundle does not, because its trace schema is strict.
 */
export interface SettlementVerificationTrace {
  readonly taskId: string;
  readonly outcome: 'verified' | 'already-complete' | 'failed';
  readonly operationId?: string;
  readonly failedLeaf?: string;
  readonly message?: string;
  readonly bundleRefs?: readonly [BundleRefV1, ...BundleRefV1[]];
  readonly qualifiers?: readonly [SettlementTraceQualifier, ...SettlementTraceQualifier[]];
}

/**
 * One unresolved task as the receipt names it for the correction. `failedLeaf` and `operationId`
 * are those of the verification segment of the task. They are absent when no segment ran.
 */
export interface SettlementUnresolvedTask extends UnresolvedTask {
  readonly failedLeaf?: string;
  readonly operationId?: string;
}

/** A decision a settlement round carries for one deviation the batch waits on. */
export interface SettlementDecision {
  readonly deviationId: string;
  readonly decision: 'accepted' | 'rejected';
  readonly actor: string;
  readonly rationale: string;
}

/**
 * The most deviations that one submitted batch carries. The bound is on the request only. A stored
 * batch has no bound, so a batch held by an earlier build still decodes.
 */
export const MAX_DEVIATIONS_PER_BATCH = 16;

/** The most affected tasks that one submitted deviation names. The bound is on the request only. */
export const MAX_AFFECTED_TASKS_PER_DEVIATION = 32;

/**
 * A deviation a held batch waits on, named on the receipt for the decision to answer.
 * `affectedTasks` is present when the deviation names tasks. The proposed change is not here: it
 * stays in the settlement bundle.
 */
export interface PendingDeviation {
  readonly deviationId: string;
  readonly deviationKind: string;
  readonly statement: string;
  readonly affectedTasks?: readonly string[];
}

/**
 * The design revision that a decision round recorded, as its receipt names it. The two versions
 * and the deviation ids are those of the `design.revised` row. The affected tasks stay on the row.
 */
export interface SettlementDesignRevision {
  readonly priorDesignVersion: number;
  readonly nextDesignVersion: number;
  readonly deviationIds: readonly string[];
}

/** One hop of a settle move: the edge that admitted, from its source phase to its target phase. */
export interface PhaseMoveHop {
  readonly from: string;
  readonly to: string;
  readonly transitionId: string;
}

/** The critic verdict that a settlement recorded: the critic step, the verdict, the tip that it judged and the dimension results. */
export interface SettledCritic {
  readonly stepId: string;
  readonly verdict: 'APPROVED' | 'NEEDS_FIXES' | 'BLOCKED';
  readonly tip: string;
  readonly dimensions?: Readonly<Record<string, boolean>>;
}

/** The synthesis boundary that a settlement recorded: the integration ref, its tip and the digest of the suite evidence there. */
export interface SettledBoundary {
  readonly ref: string;
  readonly tip: string;
  readonly suiteEvidenceDigest: string;
}

/**
 * A non-batch stage that a compiler 10 settlement judged, and the fact that the workflow-state fold sets from it.
 * - `single-agent`: the one task of the stage is accepted. The fold sets `implementation.complete`.
 * - `verify`: the integration suite passed at the observed tip, which holds each accepted head. The fold sets `validation.testsPass`.
 * - `document`: each claimed path exists at the claimed head. The fold sets the pinned fact from the paths.
 */
export type SettledStage =
  | { readonly kind: 'single-agent'; readonly stepId: string; readonly taskId: string }
  | { readonly kind: 'verify'; readonly stepId: string; readonly tip: string; readonly suiteEvidenceDigest: string }
  | {
      readonly kind: 'document';
      readonly stepId: string;
      readonly fact: 'validation.docsUpdated' | 'artifacts.sources' | 'artifacts.report';
      readonly head: string;
      readonly paths: readonly string[];
    };

/**
 * What the commit of a batch did to the phase.
 * - `moved`: one or more stage moves admitted, and the commit appended the rows of each hop before the record.
 *   `from` is the first source, `to` the last target, and `transitionId` the first move. `path` lists each hop when the walk took more than one.
 *   `phaseAttemptId` names the attempt of the last phase.
 * - `stayed`: the commit decided and kept the phase. `edges` holds historical edge verdicts when present.
 * - `not-decided`: a condition before the decide did not hold, so the commit did not decide.
 */
export type PhaseMove =
  | {
      readonly kind: 'moved';
      readonly from: string;
      readonly to: string;
      readonly transitionId: string;
      readonly guardId?: string;
      readonly phaseAttemptId: string;
      readonly path?: readonly PhaseMoveHop[];
    }
  | {
      readonly kind: 'stayed';
      readonly phase: string;
      readonly reason: 'no-edge-admits' | 'edges-admit' | 'edge-not-plain' | 'phase-blocked' | 'decision-required';
      readonly edges: readonly EdgeVerdict[];
    }
  | {
      readonly kind: 'not-decided';
      readonly reason:
        | 'outcome-does-not-move'
        | 'design-revision'
        | 'unpinned-definition'
        | 'skip-phases-config'
        | 'fold-failed'
        | 'prepared-authority-mismatch'
        | 'off-batch-step';
    };

/** What one `settle` call returns, on every outcome. */
export interface SettlementReceipt {
  readonly operationId: string;
  readonly streamId: string;
  readonly capsule: SettledCapsuleIdentity;
  readonly outcome: SettlementOutcome;
  /**
   * Under `settled`, `accepted-with-rationale` and `corrective-capsule`, the claimed tasks that
   * are recorded complete. Under each other outcome the batch verifies nothing at its read. The list
   * holds the claims with no finding, plus the tasks that settlement verified before a read changed.
   *
   * A replay can return a `rejected` receipt that an earlier build stored after a failed
   * verification. The list of that receipt holds the tasks that are recorded complete.
   */
  readonly acceptedTasks: readonly string[];
  /**
   * Under `corrective-capsule`, the tasks that the correction claims, sorted by task id. Each has
   * one entry, and the list is not empty. Each other outcome has no list. Under such an outcome,
   * either each task is complete or nothing was verified.
   */
  readonly unresolved?: readonly SettlementUnresolvedTask[];
  readonly findings: readonly SettlementFinding[];
  readonly adjudicated: SettlementCensus;
  readonly requestDigest: string;
  readonly tailSequence: number;
  /**
   * How each accepted claim was verified. It also holds an `already-complete` entry for each
   * required task that the batch does not claim and the stream shows complete. When adjudication
   * stopped the batch, it holds only the segments that ran before a read changed, and it is often
   * empty. It is optional for the same reason as `bundleRefs`.
   */
  readonly verification?: readonly SettlementVerificationTrace[];
  /** Every pinned rule's outcome. Full policy inputs and details are in the settlement bundle. */
  readonly invariantResults?: readonly Pick<InvariantEvidence['results'][number], 'id' | 'outcome'>[];
  /**
   * Every fresh settlement stamps it, but it stays optional. A replay returns the receipt stored in
   * the operation claim, and a claim from an older build does not carry the field.
   */
  readonly bundleRefs?: readonly [BundleRefV1, ...BundleRefV1[]];
  /**
   * Which settlement round of the batch this is: 0 for the round that
   * submitted it, 1 for the round that decided its held deviations. Optional
   * for the reason `bundleRefs` is.
   */
  readonly round?: number;
  /** On a held batch: what the decision round has to decide, by id. */
  readonly pendingDeviations?: readonly PendingDeviation[];
  /** On a decision round: the decisions it recorded. */
  readonly decisions?: readonly SettlementDecision[];
  /**
   * On a decision round that accepted a material deviation: the design revision it recorded. It is
   * present exactly when the round committed a `design.revised` row, whatever the outcome.
   */
  readonly designRevision?: SettlementDesignRevision;
  /**
   * What the commit did to the phase. Every commit of this build sets it. A replay returns the receipt stored in the
   * operation claim, and a claim from an earlier build does not carry the field.
   */
  readonly phaseMove?: PhaseMove;
  /** The critic verdict that the settlement commit judged at the observed integration tip. */
  readonly critic?: SettledCritic;
  /** The synthesis boundary that the settlement commit reached. */
  readonly boundary?: SettledBoundary;
  /** The single-agent, verify and document stages that a compiler 10 commit judged, in stage order. */
  readonly judgedStages?: readonly SettledStage[];
  /** The executor that the batch claims. Remit does not verify it. */
  readonly executor?: SettlementExecutor;
  /** The harness that prepare detected for the capsule. It is a separate field from the claim. */
  readonly detectedHarness?: HarnessId;
}
