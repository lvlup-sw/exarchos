/**
 * The critic stage of a settlement. A compiler 9 capsule names one critic stage, and one critic claim of a batch judges it.
 * The verdict comes from the review verdict rule over the claim counts, at the integration tip that settle observes.
 * A claim for another tip is stale. NEEDS_FIXES leaves the stage unresolved, and a blocked reason holds the batch.
 *
 * The module reads no store and no clock. The adjudication runs it on each pass.
 */

import type { InvariantAuditReview, InvariantEvidence } from '../../contract/capsule/invariant-policy.js';
import type { CapsuleStage, ExarchosCapsuleV1 } from '../../contract/capsule/exarchos-capsule.js';
import { computeVerdict, type ReviewVerdict } from '../review/verdict-rule.js';
import type { IntegrationFailure, SettlementFinding } from './adjudicate.js';

/** The result of one review dimension, as a critic claim states it. */
export interface CriticDimensionResult {
  readonly passed: boolean;
  readonly findingCount: number;
}

/** The claim of the critic stage: the reviewed tip, the finding counts and the optional review detail. */
export interface CriticClaim {
  readonly stageId: string;
  readonly reviewedTip: string;
  readonly high: number;
  readonly medium: number;
  readonly low: number;
  readonly blockedReason?: string;
  readonly dimensionResults?: Readonly<Record<string, CriticDimensionResult>>;
  readonly invariantAudit?: InvariantAuditReview;
  readonly pluginFindings?: readonly Readonly<Record<string, unknown>>[];
}

/** The name of one leaf of the critic-stage runbook. */
export type CriticLeaf = 'check_security_scan' | 'check_invariant_conformance' | 'check_review_verdict';

/** The outcome of one leaf of the critic segment: passed, failed, or an advisory leaf with findings. */
export interface CriticLeafResult {
  readonly leaf: CriticLeaf;
  readonly outcome: 'passed' | 'failed' | 'advisory';
  readonly message?: string;
}

/** The outcome of the critic segment at one tip. `failedLeaf` names the first stop leaf that failed. */
export interface CriticSegmentOutcome {
  readonly tip: string;
  readonly leaves: readonly CriticLeafResult[];
  readonly invariantEvidence?: InvariantEvidence;
  readonly failedLeaf?: CriticLeaf;
  readonly message?: string;
}

/** The critic verdict that a settlement judged at one observed tip. */
export interface CriticJudgement {
  readonly stageId: string;
  readonly stepId: string;
  readonly verdict: ReviewVerdict;
  readonly tip: string;
  /** The pass state of each review dimension that the claim names, sorted by name. */
  readonly dimensions?: Readonly<Record<string, boolean>>;
}

/** The critic stage of a capsule. */
type CriticStage = Extract<CapsuleStage, { readonly kind: 'critic' }>;

/** The critic stage of a capsule with the stage id, or undefined. */
export function criticStageOf(capsule: ExarchosCapsuleV1, stageId: string): CriticStage | undefined {
  return capsule.graph.stages?.find((stage): stage is CriticStage => stage.kind === 'critic' && stage.stageId === stageId);
}

/**
 * The findings of the shape pass for a critic claim. A claim for a stage that the capsule does not name refuses the batch.
 * A claim with a blocked reason holds the batch, because the review cannot judge the work.
 */
export function criticShapeFindings(capsule: ExarchosCapsuleV1, claim: CriticClaim): SettlementFinding[] {
  if (criticStageOf(capsule, claim.stageId) === undefined) {
    return [{
      kind: 'unknown-stage',
      subject: claim.stageId,
      at: 'critic.stageId',
      message: `the capsule names no critic stage ${JSON.stringify(claim.stageId)}`,
    }];
  }
  if (claim.blockedReason !== undefined) {
    return [{
      kind: 'critic-blocked',
      subject: claim.stageId,
      at: 'critic.blockedReason',
      message: `the critic stage ${JSON.stringify(claim.stageId)} is blocked: ${claim.blockedReason}`,
    }];
  }
  return [];
}

/** The names of the dimensions that a claim marks as failed, in name order. */
function failedDimensionsOf(claim: CriticClaim): string[] {
  return Object.entries(claim.dimensionResults ?? {}).filter(([, result]) => !result.passed).map(([name]) => name).sort();
}

/**
 * The verdict of a critic claim: the review verdict rule over the counts, and NEEDS_FIXES for a claim that marks a dimension as failed.
 * So a claim whose dimensions disagree with its counts does not give APPROVED, and the fold records no passed review with a failed dimension.
 */
export function criticClaimVerdict(claim: CriticClaim): ReviewVerdict {
  const verdict = computeVerdict(claim);
  return verdict === 'APPROVED' && failedDimensionsOf(claim).length > 0 ? 'NEEDS_FIXES' : verdict;
}

/** The pass state of each dimension that a claim names, in name order, or undefined when it names none. */
function dimensionsOf(claim: CriticClaim): Readonly<Record<string, boolean>> | undefined {
  const entries = Object.entries(claim.dimensionResults ?? {});
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([name, result]) => [name, result.passed]));
}

/**
 * The findings and the judgement of the final pass for a critic claim at the observed integration tip.
 * A claim for an unknown stage or with a blocked reason gets no final finding, because the shape pass gave one.
 *
 * A failed integration tip leaves the stage unresolved with no judgement. The critic is judged only at a green tip that holds each accepted head.
 * A claim for another tip, or with no observed tip, is stale and leaves the stage unresolved with no judgement.
 * NEEDS_FIXES leaves the stage unresolved and keeps its judgement, so the fold records the failed review.
 * A stopped critic segment at the observed tip blocks approval even when the claim has no findings.
 * A claim that marks a dimension as failed also gives NEEDS_FIXES.
 */
export function judgeCritic(
  capsule: ExarchosCapsuleV1,
  claim: CriticClaim,
  tip: string | undefined,
  segment?: CriticSegmentOutcome,
  integrationFailure?: IntegrationFailure,
): { readonly findings: SettlementFinding[]; readonly judgement?: CriticJudgement } {
  const stage = criticStageOf(capsule, claim.stageId);
  if (stage === undefined || claim.blockedReason !== undefined) return { findings: [] };
  if (integrationFailure !== undefined) {
    return {
      findings: [{
        kind: 'critic-integration-failed',
        subject: stage.stageId,
        at: 'settlementContract.integration.ref',
        message: `the integration ref ${integrationFailure.ref} gives the critic stage ${JSON.stringify(stage.stageId)} no green tip to judge: ` +
          `${integrationFailure.message}. Land the fixes on the integration ref and claim the critic again`,
      }],
    };
  }
  if (tip === undefined || claim.reviewedTip !== tip) {
    return {
      findings: [{
        kind: 'critic-stale-tip',
        subject: stage.stageId,
        at: 'critic.reviewedTip',
        message: tip === undefined
          ? `the critic stage ${JSON.stringify(stage.stageId)} has no observed integration tip to judge`
          : `the critic reviewed ${claim.reviewedTip}, and the integration tip is ${tip}. Review the tip and claim the critic again`,
      }],
    };
  }
  const failedLeafAtTip = segment?.tip === tip ? segment.failedLeaf : undefined;
  const claimVerdict = criticClaimVerdict(claim);
  const invariantFailed = failedLeafAtTip === 'check_invariant_conformance';
  const reviewFailed = failedLeafAtTip === 'check_review_verdict' && claimVerdict === 'APPROVED';
  const verdict = invariantFailed || reviewFailed ? 'NEEDS_FIXES' : claimVerdict;
  const dimensions = dimensionsOf(claim);
  const [failedDimension] = failedDimensionsOf(claim);
  const judgement: CriticJudgement = {
    stageId: stage.stageId, stepId: stage.stepId, verdict, tip, ...(dimensions === undefined ? {} : { dimensions }),
  };
  if (verdict !== 'NEEDS_FIXES') return { findings: [], judgement };
  let at = 'critic.high';
  let cause = `the critic stage ${JSON.stringify(stage.stageId)} found ${claim.high} HIGH finding(s) at ${tip}`;
  if (invariantFailed) {
    cause = `the critic segment failed its invariant leaf at ${tip}: ${segment?.message ?? 'the invariant check failed'}`;
  } else if (reviewFailed) {
    at = 'critic.dimensionResults';
    cause = `the critic segment failed its review verdict leaf at ${tip}: ${segment?.message ?? 'the review check failed'}`;
  } else if (claim.high === 0 && failedDimension !== undefined) {
    at = `critic.dimensionResults.${failedDimension}`;
    cause = `the critic stage ${JSON.stringify(stage.stageId)} marks the dimension ${JSON.stringify(failedDimension)} as failed at ${tip}`;
  }
  return {
    findings: [{
      kind: 'critic-needs-fixes',
      subject: stage.stageId,
      at,
      message: `${cause}. Land the fixes on the integration ref and claim the critic again`,
    }],
    judgement,
  };
}
