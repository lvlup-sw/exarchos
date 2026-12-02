/**
 * The settlement bundle: the detail of one `settle` adjudication.
 *
 * The ledger record and the receipt do not carry the claims or the evidence
 * that each claim cited. An auditor needs that detail, and a projection must
 * not fold it. So it goes to the run-bundle store as content-addressed bytes,
 * and the ledger record names the bytes by digest.
 *
 * The schemas are strict. The encoding is canonical JSON, so one document
 * always gives one digest.
 */

import { InvariantEvidenceSchema } from '../../contract/capsule/invariant-policy.js';
import { z } from 'zod';
import { TaskVerificationCoordinateSchema } from '../../contract/capsule/remit-capsule.js';

import { canonicalJson } from '../../contract/request-context.js';
import { BundleRefV1Schema } from '../../events/bundle/digest-references.js';
import { ArtifactIdSchema, type ArtifactId } from '../../workflow/admission/types.js';
import { SETTLEMENT_FINDING_KINDS, SETTLEMENT_OUTCOMES } from './adjudicate.js';
import { ClaimTraceSchema, CriticClaimTraceSchema, DocumentClaimTraceSchema } from './claim-codec.js';
import { SettlementExecutorSchema, SettlementJudgedStage } from '../../events/schemas.js';

/** The `kind` discriminator every settlement bundle carries. */
export const SETTLEMENT_BUNDLE_KIND = 'settlement-adjudication';

/** The document version. Change it when a reader of this shape can misread the next shape. */
export const SETTLEMENT_BUNDLE_VERSION = '1.0';

const FindingSchema = z
  .object({
    kind: z.enum(SETTLEMENT_FINDING_KINDS),
    subject: z.string().min(1),
    at: z.string().min(1),
    message: z.string().min(1),
  })
  .strict();

/**
 * One deviation as the batch carried it, in the normal form that its id hashes. The two optional
 * fields have no bound here. The request bounds them, and a stored batch must always decode.
 */
const DeviationSchema = z
  .object({
    deviationKind: z.string().min(1),
    statement: z.string().min(1),
    affectedTasks: z.array(z.string().min(1)).optional(),
    proposedChange: z.string().min(1).optional(),
  })
  .strict();

/** One decision a decision round carried, as it was applied. */
const DecisionSchema = z
  .object({
    deviationId: z.string().min(1),
    decision: z.enum(['accepted', 'rejected']),
    actor: z.string().min(1),
    rationale: z.string().min(1),
  })
  .strict();

/**
 * The persisted denominator. Zero findings over zero claims and zero findings
 * over forty claims are different facts. After the run, only these counts tell
 * them apart.
 */
const CensusSchema = z
  .object({
    claims: z.number().int().nonnegative(),
    requiredResults: z.number().int().nonnegative(),
    fields: z.number().int().nonnegative(),
    evidence: z.number().int().nonnegative(),
    deviations: z.number().int().nonnegative(),
    /** Absent only on a bundle written before settlement verified anything. */
    verification: z.number().int().nonnegative().optional(),
    /** Absent only on a bundle written before held batches took decisions. */
    decisions: z.number().int().nonnegative().optional(),
  })
  .strict();

/**
 * How settlement read the completion of one task. The task is one with an
 * accepted claim, or a required task that the stream already showed complete.
 * The segment detail is in its own bundle, named by `bundleRefs`. This trace
 * records only how the settlement read it.
 * `treeCommit` is the head that the static-analysis row of a verified segment
 * names. It is the landing input of the task, and the receipt does not carry it.
 */
const VerificationTraceSchema = z
  .object({
    taskId: z.string().min(1),
    outcome: z.enum(['verified', 'already-complete', 'failed']),
    operationId: z.string().min(1).optional(),
    failedLeaf: z.string().min(1).optional(),
    message: z.string().min(1).optional(),
    bundleRefs: z.array(BundleRefV1Schema).min(1).optional(),
    treeCommit: z.string().min(1).optional(),
    coordinate: TaskVerificationCoordinateSchema.optional(),
  })
  .strict();

/**
 * The integration record of a settlement that judged the integration tip.
 * `ref` is the full integration ref, `tip` the commit that settle captured and `observedAt` the time of its final observation.
 * `attemptBinding` is the `settle-integration:` operation that binds the stored request.
 * `suiteEvidenceDigest` names the stored local observation of the suite run. The run bundle store keeps that observation under this digest.
 * A bundle of the retired verifier holds the digest of its signed suite evidence, and it reads unchanged.
 *
 * Both are present only for a resolved suite that settle ran. An unresolved suite or an unmerged head leaves both out.
 */
const IntegrationRecordSchema = z
  .object({
    ref: z.string().min(1),
    tip: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/),
    observedAt: z.iso.datetime({ offset: true }),
    attemptBinding: z.string().min(1).optional(),
    suiteEvidenceDigest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  })
  .strict();

/** A full Git object name: 40 hex digits for SHA-1, or 64 for SHA-256. */
const CommitSchema = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/);

/**
 * The critic verdict that an adjudication judged at the observed integration tip.
 * `dimensions` holds the pass state of each review dimension that the claim names. A stale critic tip gives no record.
 */
export const SettledCriticSchema = z
  .object({
    stepId: z.string().min(1),
    verdict: z.enum(['APPROVED', 'NEEDS_FIXES', 'BLOCKED']),
    tip: CommitSchema,
    dimensions: z.record(z.string(), z.boolean()).optional(),
  })
  .strict();

/** The synthesis boundary that an adjudication reached: the integration ref, its tip and the evidence of the suite run there. */
export const SettledBoundarySchema = z
  .object({
    ref: z.string().min(1),
    tip: CommitSchema,
    suiteEvidenceDigest: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export const SettlementBundleV1Schema = z
  .object({
    bundleVersion: z.literal(SETTLEMENT_BUNDLE_VERSION),
    kind: z.literal(SETTLEMENT_BUNDLE_KIND),
    operationId: z.string().min(1),
    streamId: z.string().min(1),
    requestDigest: z.string().min(1),
    /** Which capsule was pinned, so a reader can recover the terms applied. */
    capsule: z
      .object({
        workflowId: z.string().min(1),
        definitionVersion: z.string().min(1),
        designVersion: z.string().min(1),
        capsuleVersion: z.number().int().min(1),
        batchId: z.string().min(1),
      })
      .strict(),
    outcome: z.enum(SETTLEMENT_OUTCOMES),
    acceptedTasks: z.array(z.string().min(1)),
    findings: z.array(FindingSchema),
    /** The claims as adjudicated: the arguments that the verdict came from. The claim codec owns the shape of each. */
    claims: z.array(ClaimTraceSchema),
    deviations: z.array(DeviationSchema),
    /**
     * The decisions this round applied. It is empty on the round that submitted
     * the batch, and absent only on a bundle written before held batches took
     * decisions.
     */
    decisions: z.array(DecisionSchema).optional(),
    /** The decision round, present on that round's bundle alone. */
    round: z.number().int().positive().optional(),
    adjudicated: CensusSchema,
    /**
     * Optional only for a bundle written before settlement verified anything.
     * This build always writes the list. When adjudication stopped the batch,
     * it holds only the traces of the segments that ran before a read changed,
     * and it is often empty.
     */
    verification: z.array(VerificationTraceSchema).optional(),
    /** Present only on a bundle whose adjudication judged the integration tip. */
    integration: IntegrationRecordSchema.optional(),
    /** The critic claim of a batch, as adjudicated. The claim codec owns its shape. */
    criticClaim: CriticClaimTraceSchema.optional(),
    invariantEvidence: InvariantEvidenceSchema.optional(),
    /** The critic verdict that the adjudication judged at the observed tip. */
    critic: SettledCriticSchema.optional(),
    /** The synthesis boundary that the adjudication reached. */
    boundary: SettledBoundarySchema.optional(),
    /** The document claims of a compiler 10 batch, as adjudicated. The claim codec owns their shape. */
    documentClaims: z.array(DocumentClaimTraceSchema).min(1).optional(),
    /** The single-agent, verify and document stages that the adjudication judged. */
    judgedStages: z.array(SettlementJudgedStage).min(1).optional(),
    /** The executor that the batch claims. Remit records it and does not verify it. */
    executor: SettlementExecutorSchema.optional(),
    settledAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export type SettlementBundleV1 = z.infer<typeof SettlementBundleV1Schema>;

/**
 * The artifact id beside the digest, built from the batch and the capsule
 * version. A reader with a ledger record can name the bundle without resolving
 * it. The store keys bytes by digest, not by this id, so a collision here is
 * only a naming coincidence.
 */
export function settlementBundleArtifactId(batchId: string, capsuleVersion: number): ArtifactId {
  return ArtifactIdSchema.parse(
    `run-bundle:${SETTLEMENT_BUNDLE_KIND}:${batchId}:${capsuleVersion}`,
  );
}

/**
 * Encode a document to the bytes that the store hashes. The schema parses the
 * document first, so a document that the schema rejects never reaches custody.
 */
export function encodeSettlementBundle(document: SettlementBundleV1): Uint8Array {
  const validated = SettlementBundleV1Schema.parse(document);
  return Buffer.from(`${canonicalJson(validated)}\n`, 'utf8');
}

/**
 * Decode bytes from the store. Throws on anything the schema does not admit,
 * so a partial document never reports facts that the producer did not write.
 */
export function decodeSettlementBundle(bytes: Uint8Array): SettlementBundleV1 {
  const parsed: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'));
  return SettlementBundleV1Schema.parse(parsed);
}
