/**
 * The document stages of a compiler 10 settlement. A document claim names its stage, the claimed head and the produced paths.
 * Settle reads the tree of the claimed head in the capsule scope, and each path must exist there as a file. No gate runs.
 * When the capsule pins an integration ref, its tip must contain the head. When the capsule has tasks, each path must differ from the task base commit.
 *
 * An accepted document stage gives the fact that the capsule pins for it, so the workflow-state fold can set it.
 *
 * The module reads no store and no clock. The adjudication runs it on each pass, and the handler supplies the tree observations.
 */

import type { CapsuleDocumentFact, CapsuleStage, ExarchosCapsuleV1 } from '../../contract/capsule/exarchos-capsule.js';
import type { SettlementFinding } from './adjudicate.js';

/** The claim of one document stage: the stage, the head commit that holds the documents and the produced paths. */
export interface DocumentClaim {
  readonly stageId: string;
  readonly head: string;
  readonly paths: readonly string[];
}

/**
 * The tree observation of one claimed head, or the reason that the read refused. An observation names the claimed paths that the tree lacks.
 * It also names the claimed paths that are unchanged from a task base commit, and the integration tip that does not contain the head.
 */
export type DocumentObservation =
  | { readonly kind: 'observed'; readonly head: string; readonly missing: readonly string[]; readonly unchanged?: readonly string[]; readonly unmergedFrom?: string }
  | { readonly kind: 'refused'; readonly head: string; readonly reason: string };

/** A document stage that a settlement accepted: the step, the fact that it sets, the head and the paths. */
export interface SettledDocument {
  readonly stageId: string;
  readonly stepId: string;
  readonly fact: CapsuleDocumentFact;
  readonly head: string;
  readonly paths: readonly string[];
}

/** The document stage of a capsule. */
type DocumentStage = Extract<CapsuleStage, { readonly kind: 'document' }>;

/** The document stage of a capsule with the stage id, or undefined. */
export function documentStageOf(capsule: ExarchosCapsuleV1, stageId: string): DocumentStage | undefined {
  return capsule.graph.stages?.find((stage): stage is DocumentStage => stage.kind === 'document' && stage.stageId === stageId);
}

/**
 * The findings of the shape pass for the document claims. A claim for a stage that the capsule does not name refuses the batch.
 * A second claim for one stage refuses the batch, because settle cannot judge one stage twice.
 */
export function documentShapeFindings(capsule: ExarchosCapsuleV1, claims: readonly DocumentClaim[]): SettlementFinding[] {
  const findings: SettlementFinding[] = [];
  const seen = new Set<string>();
  claims.forEach((claim, index) => {
    const at = `documents[${index}].stageId`;
    if (documentStageOf(capsule, claim.stageId) === undefined) {
      findings.push({ kind: 'unknown-stage', subject: claim.stageId, at, message: `the capsule names no document stage ${JSON.stringify(claim.stageId)}` });
      return;
    }
    if (seen.has(claim.stageId)) {
      findings.push({ kind: 'duplicate-claim', subject: claim.stageId, at,
        message: `two document claims for stage ${JSON.stringify(claim.stageId)} — settlement cannot adjudicate a stage twice` });
    }
    seen.add(claim.stageId);
  });
  return findings;
}

/**
 * The findings and the accepted stages of the final pass for the document claims.
 * A claim with no observation, a refused read, a missing path, a head off the integration ref or an unchanged path leaves its stage unresolved.
 * The finding names the stage id as its subject.
 * A claim for an unknown stage gets no final finding, because the shape pass gave one.
 */
export function judgeDocuments(
  capsule: ExarchosCapsuleV1,
  claims: readonly DocumentClaim[],
  observations: ReadonlyMap<string, DocumentObservation> | undefined,
): { readonly findings: SettlementFinding[]; readonly accepted: SettledDocument[] } {
  const findings: SettlementFinding[] = [];
  const accepted: SettledDocument[] = [];
  claims.forEach((claim, index) => {
    const stage = documentStageOf(capsule, claim.stageId);
    if (stage === undefined) return;
    const at = `documents[${index}].paths`;
    const observed = observations?.get(claim.stageId);
    if (observed === undefined || observed.head !== claim.head || observed.kind === 'refused') {
      findings.push({ kind: 'document-unverified', subject: stage.stageId, at,
        message: `the tree of ${claim.head} could not be read for the document stage ${JSON.stringify(stage.stageId)}` +
          (observed?.kind === 'refused' ? `: ${observed.reason}` : '') + '. Commit the documents and claim the stage again' });
      return;
    }
    if (observed.missing.length > 0) {
      findings.push({ kind: 'document-unverified', subject: stage.stageId, at,
        message: `the tree of ${claim.head} lacks the claimed path(s) ${observed.missing.map((path) => JSON.stringify(path)).join(', ')}. ` +
          'Commit the documents and claim the stage again' });
      return;
    }
    if (observed.unmergedFrom !== undefined) {
      findings.push({ kind: 'document-unverified', subject: stage.stageId, at: `documents[${index}].head`,
        message: `the integration tip ${observed.unmergedFrom} does not contain the document head ${claim.head}. Land the documents on the integration ref and claim the stage again` });
      return;
    }
    if ((observed.unchanged ?? []).length > 0) {
      findings.push({ kind: 'document-unverified', subject: stage.stageId, at,
        message: `the claimed path(s) ${(observed.unchanged ?? []).map((path) => JSON.stringify(path)).join(', ')} are unchanged from the task base commit. ` +
          'Commit the produced documents and claim the stage again' });
      return;
    }
    accepted.push({ stageId: stage.stageId, stepId: stage.stepId, fact: stage.fact, head: claim.head, paths: [...claim.paths] });
  });
  return { findings, accepted };
}
