/** Immutable invariant policy carried in a prepared capsule. */
import { z } from 'zod';
import { SharedStableIdSchema } from './stable-id.js';

const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const RuleSourceSchema = z.object({
  kind: z.enum(['shipped', 'catalog', 'design']),
  reference: z.string().min(1).max(512),
  digest: DigestSchema,
  revision: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/).optional(),
}).strict();

/** The authoring record keeps the predicate object. Prepare validates it with the catalog evaluator's schema. */
export const AuthoredPolicyCheckSchema = z.object({
  id: SharedStableIdSchema,
  summary: z.string().trim().min(1).max(4_096),
  enforcement: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('check'), check: z.record(z.string(), z.unknown()) }).strict(),
    z.object({ mode: z.literal('audit'), 'audit-prompt': z.string().trim().min(1).max(8_192) }).strict(),
  ]),
}).strict();

const CheckSchema = z.object({ mode: z.literal('check'), tree: z.string().min(1).max(32_768) }).strict();
const AuditSchema = z.object({ mode: z.literal('audit'), rubric: z.string().min(1).max(8_192) }).strict();
export const CapsuleInvariantRuleSchema = z.object({
  id: SharedStableIdSchema,
  summary: z.string().min(1).max(4_096),
  source: RuleSourceSchema,
  paths: z.array(z.string().min(1).max(512)).max(64),
  effect: z.enum(['blocking', 'advisory']),
  taskId: SharedStableIdSchema.optional(),
  enforcement: z.discriminatedUnion('mode', [CheckSchema, AuditSchema]),
}).strict();

export const CapsuleInvariantPolicySchema = z.object({
  evaluator: z.literal('invariant-diff-v1'),
  scoped: z.boolean(),
  rules: z.array(CapsuleInvariantRuleSchema).max(64),
}).strict();

export type CapsuleInvariantPolicy = z.infer<typeof CapsuleInvariantPolicySchema>;
export type CapsuleInvariantRule = z.infer<typeof CapsuleInvariantRuleSchema>;

export const InvariantAuditReviewSchema = z.object({
  approvalDigest: DigestSchema,
  results: z.array(z.object({
    id: SharedStableIdSchema,
    verdict: z.enum(['satisfied', 'violated', 'insufficient']),
    quote: z.string().min(1).max(2_048).optional(),
  }).strict()).max(64),
}).strict();

export type InvariantAuditReview = z.infer<typeof InvariantAuditReviewSchema>;

export const InvariantOutcomeSchema = z.enum(['passed', 'failed', 'unresolved', 'not_applicable']);

export const InvariantEvidenceSchema = z.object({
  policyDigest: DigestSchema,
  base: z.string().optional(),
  tip: z.string().optional(),
  paths: z.array(z.string()).max(4096),
  inputs: z.array(z.object({ ids: z.array(SharedStableIdSchema), diff: z.string().max(524_288) }).strict()).max(64),
  results: z.array(z.object({
    id: SharedStableIdSchema,
    outcome: InvariantOutcomeSchema,
    detail: z.string().max(4_096).optional(),
  }).strict()).max(64),
}).strict();

export type InvariantEvidence = z.infer<typeof InvariantEvidenceSchema>;
