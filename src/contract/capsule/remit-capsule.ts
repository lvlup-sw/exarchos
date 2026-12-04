// The authored contract of the Remit workflow capsule.
// A capsule is the compiled form of a workflow: intent, bound knowledge, and authority in one immutable, version-pinned artifact.
// The harness executes it with no governance callbacks. Settlement judges the returned claims against the pinned capsule.
// `authority` and the digest vocabulary derive from the workflow-definition kernel package (see `kernel-derivation.ts`).
//
// `graph` names kernel steps by id and does not restate their structure.
// The kernel enforces graph integrity with a refinement, and a refinement does not survive into JSON Schema.
// So integrity is a separate pass in `capsule-references.ts`.
// Each constraint here is structural: a required key, a `.min(1)`, or a discriminated union.
// The round-trip guard compares this schema with its JSON Schema projection, and Ajv cannot see a refinement.

import { z } from 'zod';
import {
  type WorkflowAuthorityV1,
  WorkflowAuthorityStatementV1Schema,
  WorkflowAuthorityV1Schema,
  WorkflowDefinitionV1Schema,
} from '@lvlup-sw/strategos-contracts';
import { zodToJsonSchema } from '../../utils/json-schema.js';
import { VerificationProfileSchema } from '../../workflow/verification/profile.js';
import { EdgeConditionDeclarationSchema, EdgeConditionNodeSchema } from './condition-schema.js';
import { SharedStableIdSchema } from './stable-id.js';
import { CHECK_CASES_MAX, CheckDomainSchema, CheckJsonValueSchema } from '../../workflow/design-record/decision-check.js';
import { CapsuleInvariantPolicySchema } from './invariant-policy.js';
import { deepStrictify, requireNonEmptyArrayFields, unwrapOptional } from './kernel-derivation.js';

/** The capsule format version. It versions the shape of this file, not one compilation. */
export const CAPSULE_FORMAT_VERSION: '1' = '1';

/**
 * The authority categories that a capsule must carry, each one non-empty.
 * The kernel makes them optional, but settlement judges against authority, so an empty block cannot settle.
 * `goals` is not in the list, because this contract keeps goals under `intent`.
 */
export const CAPSULE_REQUIRED_AUTHORITY_CATEGORIES: readonly string[] = [
  'invariants',
  'assumptions',
  'delegatedDecisions',
  'escalationBoundaries',
];
/**
 * One authority or intent statement: the kernel shape, closed.
 * The annotation gives arrays a typed statement instead of `unknown[]`. `deepStrictify` keeps the source type, so no cast occurs.
 */
const CapsuleStatementSchema: z.ZodType<CapsuleAuthorityStatement> = deepStrictify(
  WorkflowAuthorityStatementV1Schema,
);

/** The content-digest vocabulary of the kernel. */
const KernelDigestSchema = unwrapOptional(WorkflowDefinitionV1Schema.shape.contentHash);
/** One statement, as the kernel types it. */
type CapsuleAuthorityStatement = NonNullable<WorkflowAuthorityV1['invariants']>[number];
/** The authority block of a capsule. The shape derives from the kernel. This contract adds only the required categories. */
export interface RemitCapsuleAuthorityV1 {
  readonly invariants: readonly CapsuleAuthorityStatement[];
  readonly assumptions: readonly CapsuleAuthorityStatement[];
  readonly delegatedDecisions: readonly CapsuleAuthorityStatement[];
  readonly escalationBoundaries: readonly CapsuleAuthorityStatement[];
  readonly goals?: readonly CapsuleAuthorityStatement[];
}

/**
 * The authority block schema: the kernel shape, closed, with empty categories refused.
 * The type is asserted, because the derivation builds the schema at runtime.
 * The derivation tests compare its JSON Schema with the kernel JSON Schema to keep the assertion true.
 */
export const RemitCapsuleAuthorityV1Schema = requireNonEmptyArrayFields(
  deepStrictify(WorkflowAuthorityV1Schema),
  CAPSULE_REQUIRED_AUTHORITY_CATEGORIES,
) as z.ZodType<RemitCapsuleAuthorityV1>;

/** The compile-time assertion helpers for `@proof` types. */
type Expect<T extends true> = T;
type IsNotAssignable<A, B> = A extends B ? false : true;

/**
 * The capsule authority narrows the kernel authority and adds no category.
 * `Expect` requires `true`, so the compiler fails when the narrowing stops.
 * @proof
 */
export type _CapsuleAuthorityInventsNoCategory = Expect<
  keyof RemitCapsuleAuthorityV1 extends keyof WorkflowAuthorityV1 ? true : false
>;

/**
 * The kernel authority does not satisfy the capsule authority. In the kernel, `{}` is a valid authority.
 * This assertion fails when the required categories become optional.
 * @proof
 */
export type _KernelAuthorityDoesNotSatisfyTheCapsule = Expect<
  IsNotAssignable<WorkflowAuthorityV1, RemitCapsuleAuthorityV1>
>;
/** The source of this capsule, and which compilation it is. */
export const CapsuleIdentitySchema = z
  .object({
    workflowId: SharedStableIdSchema,
    /** The digest of the source workflow definition. */
    definitionVersion: KernelDigestSchema,
    designVersion: SharedStableIdSchema,
    /** The compilation number of that design. It increases per workflow. */
    capsuleVersion: z.number().int().min(1),
  })
  .strict();

/** What the workflow is for. Goals live here, not in `authority`. */
export const CapsuleIntentSchema = z
  .object({
    goals: z.array(CapsuleStatementSchema).min(1),
    nonGoals: z.array(CapsuleStatementSchema),
    successCriteria: z.array(CapsuleStatementSchema).min(1),
  })
  .strict();

/** The wait modes of a join. A consumer that needs the bare list reads `.options`. */
export const CapsuleJoinModeSchema = z.enum(['all', 'any', 'quorum']);

/** Relative authored paths preserve spelling and cannot escape their checkout. */
const CapsuleContextPathSchema = z.string().min(1).max(512)
  .regex(/^(?!\/)(?![A-Za-z]:)(?!.*\\)(?!.*\u0000)(?!.*(?:^|\/)\.\.(?:\/|$)).+$/);

/** Authored knowledge references are bounded names, not resolved external contents. */
export const CapsuleKnowledgeSliceSchema = z.object({
  invariantIds: z.array(SharedStableIdSchema).max(64),
  adrRefs: z.array(z.string().min(1).max(512)).max(64),
  symbols: z.array(z.string().min(1).max(512)).max(64),
  files: z.array(CapsuleContextPathSchema).max(64),
}).strict();

/**
 * Eager guidance for one task. Source text remains with its digest for review and replay.
 * `checks` holds the testgen request of each approved decision with a `testgen` check that reaches the task.
 * The `propertyRef` of a request is the unit reference of its decision. The field is absent when no such decision reaches the task.
 */
const CapsuleBoundKnowledgeSchema = z.object({
  mustPreserve: z.array(CapsuleStatementSchema).max(64),
  rationale: z.array(CapsuleStatementSchema).max(32),
  assumptions: z.array(CapsuleStatementSchema).max(32),
  delegatedChoices: z.array(CapsuleStatementSchema).max(32),
  escalationTriggers: z.array(CapsuleStatementSchema).max(32),
  decisions: z.array(z.object({
    reference: CapsuleContextPathSchema, digest: KernelDigestSchema, text: z.string().min(1).max(4096),
  }).strict()).max(16),
  checks: z.array(z.object({
    decisionId: SharedStableIdSchema,
    request: z.object({
      contractVersion: z.literal(2),
      propertyRef: z.string().min(1).max(512),
      assumptions: z.array(z.string()).max(0),
      domain: CheckDomainSchema,
      cases: z.array(CheckJsonValueSchema).min(2).max(CHECK_CASES_MAX),
    }).strict(),
  }).strict()).min(1).max(16).optional(),
}).strict();

/** Source offsets use UTF-16 with an exclusive end and one-based line coordinates. */
const CapsuleSourceSpanSchema = z.object({
  start: z.number().int().nonnegative(), end: z.number().int().nonnegative(),
  startLine: z.number().int().positive(), endLine: z.number().int().positive(),
}).strict();

/** The worker context is copied from approved custody. Byte limits are checked by reference validation. */
export const CapsuleTaskContextSchema = z.object({
  taskId: SharedStableIdSchema,
  title: z.string().min(1).max(256), instructions: z.string().min(1).max(8192),
  files: z.array(CapsuleContextPathSchema).min(1).max(64),
  testFiles: z.array(CapsuleContextPathSchema).max(64),
  acceptance: z.array(z.string().min(1).max(2048)).min(1).max(16),
  riskTier: z.enum(['low', 'medium', 'high']), boundaryTouching: z.boolean(),
  testLayer: z.enum(['acceptance', 'integration', 'unit', 'property']),
  blockedBy: z.array(SharedStableIdSchema),
  source: z.object({ reference: CapsuleContextPathSchema, digest: KernelDigestSchema, span: CapsuleSourceSpanSchema }).strict(),
  /** The key in contracts.taskResults, which must equal this task id. */
  resultContractRef: SharedStableIdSchema,
  knowledgeSlice: CapsuleKnowledgeSliceSchema,
  boundKnowledge: CapsuleBoundKnowledgeSchema.optional(),
}).strict();

/** One unit of work, named by id. */
export const CapsuleTaskSchema = z
  .object({
    taskId: SharedStableIdSchema,
    title: z.string().min(1).max(256),
    /** The kernel step this task compiled from, when it compiled from one. */
    stepId: SharedStableIdSchema.optional(),
    /** The stage of the task. A task-batch stage holds every task of a batch, and a single-agent stage holds one task. */
    stage: z.object({ kind: z.enum(['task-batch', 'single-agent']), stepId: SharedStableIdSchema }).strict().optional(),
    taskContext: CapsuleTaskContextSchema.optional(),
  })
  .strict();

/**
 * The verdict rule of a critic stage. It names the computeVerdict thresholds of the review verdict.
 * A blocked reason gives BLOCKED. More HIGH findings than `maxHigh` give NEEDS_FIXES. Each other count gives APPROVED.
 */
export const CapsuleReviewAcceptanceSchema = z
  .object({
    rule: z.literal('compute-verdict-v1'),
    maxHigh: z.literal(0),
    blockOnReason: z.literal(true),
  })
  .strict();

/** The name of the result contract of a critic claim. Settle decodes the critic claim with this contract. */
export const CRITIC_RESULT_CONTRACT_REF = 'critic-result-v1';

/** The critic result reserves five dimensions for the review checklist. */
export const MAX_CRITIC_DIMENSIONS = 32;
export const MAX_CRITIC_AUDIT_INVARIANTS = MAX_CRITIC_DIMENSIONS - 5;

/**
 * The typed review context of a critic stage: the acceptance rule, the invariants that the critic checks, and the result contract of its claim.
 * Each invariant id names an invariant of the capsule authority. The reference pass checks that rule.
 */
export const CapsuleReviewContextSchema = z
  .object({
    acceptance: CapsuleReviewAcceptanceSchema,
    invariantIds: z.array(SharedStableIdSchema).max(64),
    auditInvariantIds: z.array(SharedStableIdSchema).max(MAX_CRITIC_AUDIT_INVARIANTS).optional(),
    resultContractRef: z.literal(CRITIC_RESULT_CONTRACT_REF),
  })
  .strict();

/**
 * The fact that an accepted document stage sets. The workflow-state fold writes it from the settlement record.
 * `validation.docsUpdated` becomes true, `artifacts.sources` holds the produced paths, and `artifacts.report` holds the first path.
 */
export const CapsuleDocumentFactSchema = z.enum(['validation.docsUpdated', 'artifacts.sources', 'artifacts.report']);

/** The fact of a document stage, as {@link CapsuleDocumentFactSchema} parses it. */
export type CapsuleDocumentFact = z.infer<typeof CapsuleDocumentFactSchema>;

/**
 * One stage of the capsule graph, in definition order. A task-batch stage holds the tasks, and a single-agent stage holds one task.
 * The integration suite at the observed tip judges a verify stage, with no claim. One critic claim judges a critic stage.
 *
 * One document claim that lists the produced paths judges a document stage. Settle alone judges a boundary stage.
 * The stage id equals the step id. The reference pass checks the order and the count of each kind.
 */
export const CapsuleStageSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('task-batch'), stageId: SharedStableIdSchema, stepId: SharedStableIdSchema }).strict(),
  z.object({ kind: z.literal('single-agent'), stageId: SharedStableIdSchema, stepId: SharedStableIdSchema }).strict(),
  z.object({ kind: z.literal('verify'), stageId: SharedStableIdSchema, stepId: SharedStableIdSchema }).strict(),
  z
    .object({ kind: z.literal('document'), stageId: SharedStableIdSchema, stepId: SharedStableIdSchema, fact: CapsuleDocumentFactSchema })
    .strict(),
  z
    .object({
      kind: z.literal('critic'),
      stageId: SharedStableIdSchema,
      stepId: SharedStableIdSchema,
      reviewContext: CapsuleReviewContextSchema,
    })
    .strict(),
  z.object({ kind: z.literal('boundary'), stageId: SharedStableIdSchema, stepId: SharedStableIdSchema }).strict(),
]);

/** One stage of the capsule graph, as {@link CapsuleStageSchema} parses it. */
export type CapsuleStage = z.infer<typeof CapsuleStageSchema>;

export const CapsuleDependencySchema = z
  .object({ from: SharedStableIdSchema, to: SharedStableIdSchema })
  .strict();

export const CapsuleJoinSchema = z
  .object({
    joinId: SharedStableIdSchema,
    forTaskId: SharedStableIdSchema.optional(),
    waitsFor: z.array(SharedStableIdSchema).min(2),
    mode: CapsuleJoinModeSchema,
  })
  .strict();

/** The test for a finished graph. */
export const CapsuleCompletionPredicateSchema = z
  .object({
    /** The closed condition AST. It holds no expression, command, or closure. */
    condition: EdgeConditionNodeSchema,
    /** The facts and events that the condition can name, so a consumer can compile it. */
    declares: EdgeConditionDeclarationSchema,
  })
  .strict();

/**
 * The semantic task graph. Acyclicity and id resolution are not structural, so this schema does not express them.
 * `capsule-references.ts` checks both over a structurally valid document.
 */
export const CapsuleGraphSchema = z
  .object({
    /** The tasks of the capsule. Only a compiler 10 capsule with no task stage has none, and the reference pass checks that rule. */
    tasks: z.array(CapsuleTaskSchema),
    dependencies: z.array(CapsuleDependencySchema),
    joins: z.array(CapsuleJoinSchema),
    completionPredicate: CapsuleCompletionPredicateSchema,
    /** The stages of the capsule in definition order. The current compiler lists the stages it selected. */
    stages: z.array(CapsuleStageSchema).min(1).optional(),
  })
  .strict();

/** The kinds of a task input or result field. */
export const CapsuleFieldTypeSchema = z.enum([
  'string',
  'number',
  'boolean',
  'array',
  'object',
]);

/** One field of a task input or result. It is flat, so a nested payload must name a schema. */
export const CapsuleFieldDescriptorSchema = z
  .object({
    name: SharedStableIdSchema,
    type: CapsuleFieldTypeSchema,
    required: z.boolean(),
  })
  .strict();

/**
 * What a worker can propose when the capsule assumptions are wrong.
 * `materialDeviationKinds` lists the material kinds: an accepted deviation of a material kind revises the design.
 * An absent list means that no kind is material, so a capsule stored without the list keeps its meaning.
 * The rule is structural. This schema does not compare the material kinds with the allowed kinds.
 */
export const CapsuleDeviationEnvelopeSchema = z
  .object({
    allowedDeviationKinds: z.array(SharedStableIdSchema).min(1),
    materialDeviationKinds: z.array(SharedStableIdSchema).optional(),
    requiresApproval: z.boolean(),
  })
  .strict();

/** The typed shapes that settlement judges a returned claim against. */
export const CapsuleContractsSchema = z
  .object({
    taskInputs: z.record(SharedStableIdSchema, z.array(CapsuleFieldDescriptorSchema)),
    taskResults: z.record(SharedStableIdSchema, z.array(CapsuleFieldDescriptorSchema)),
    evidenceKinds: z.array(SharedStableIdSchema).min(1),
    deviationEnvelope: CapsuleDeviationEnvelopeSchema,
  })
  .strict();

/**
 * The bound design knowledge. `eager` is closed and refuses supplement keys. `hybrid` requires a budget.
 * It is a discriminated union, because a refinement does not survive into JSON Schema.
 */
export const CapsuleKnowledgeSchema = z.discriminatedUnion('mode', [
  z
    .object({
      mode: z.literal('eager'),
      rationale: z.array(CapsuleStatementSchema),
      patterns: z.array(CapsuleStatementSchema),
      glossary: z.array(CapsuleStatementSchema),
    })
    .strict(),
  z
    .object({
      mode: z.literal('hybrid'),
      rationale: z.array(CapsuleStatementSchema),
      patterns: z.array(CapsuleStatementSchema),
      glossary: z.array(CapsuleStatementSchema),
      unresolvedRefs: z.array(SharedStableIdSchema),
      /** The byte budget that a runtime can spend to fetch unbound knowledge. */
      supplementBudget: z.number().int().min(1),
    })
    .strict(),
]);

/** Runtime capability constraints. The one optional section. */
export const CapsuleExecutionProfileSchema = z
  .object({
    capabilities: z.array(SharedStableIdSchema).min(1),
    preferredAgentKinds: z.array(SharedStableIdSchema).optional(),
  })
  .strict();

/** One record this capsule compiled from, named by id and pinned by digest. */
export const CapsuleSourceSchema = z
  .object({ sourceId: SharedStableIdSchema, digest: KernelDigestSchema })
  .strict();

/** The compilation audit trail. */
export const CapsuleProvenanceSchema = z
  .object({
    sources: z.array(CapsuleSourceSchema).min(1),
    compiledAt: z.iso.datetime({ offset: true }),
    compilerVersion: SharedStableIdSchema,
  })
  .strict();

/** The risk tiers that route task verification. */
export const CapsuleRiskTierSchema = z.enum(['low', 'medium', 'high']);

/**
 * A git ref that a task diff is measured against, in a safe subset of git ref names. It starts with a
 * letter, a digit or an underscore, so git never reads it as an option. It holds no whitespace and no
 * `..`, so it never names a range. It is a pattern, not a refinement, so the JSON Schema projection
 * carries the same rule.
 */
export const CapsuleBaseRefSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(
    /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9._/+@-]*$/,
    'a base ref starts with a letter, digit or underscore, contains no "..", and uses only letters, digits and . _ / + @ -',
  );

/**
 * A full git object name: 40 hex digits for SHA-1, or 64 for SHA-256. It is a pattern, not a refinement,
 * so the JSON Schema projection carries the same rule.
 */
const CapsuleCommitSchema = z
  .string()
  .regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/, 'a commit is a full object name of 40 or 64 lowercase hex digits');

/**
 * An absolute path in POSIX form: a slash, or a drive letter and a slash. It is a pattern, not a refinement,
 * so the JSON Schema projection carries the same rule.
 */
const CapsuleAbsolutePathSchema = z
  .string()
  .max(4096)
  .regex(/^(?:\/|[A-Za-z]:\/)/, 'a path starts with "/" or with a drive letter and "/"');

/** A content-addressed proof reference uses the existing artifact id and digest grammar. */
const CapsuleProofReferenceSchema = z.object({
  artifactId: SharedStableIdSchema,
  digest: z.object({ algorithm: z.literal('sha256'), value: KernelDigestSchema }).strict(),
}).strict();

/** Committed segment identity is shared by accepted and same-outer provisional proof. */
const CapsuleBlockerSegmentSchema = z.object({
  taskId: SharedStableIdSchema, headCommit: CapsuleCommitSchema, capsule: CapsuleIdentitySchema,
  outerOperationId: SharedStableIdSchema, segmentOperationId: SharedStableIdSchema,
  segmentRecord: z.object({ eventId: SharedStableIdSchema, sequence: z.number().int().positive(), timestamp: z.string().min(1) }).strict(),
  runBundle: CapsuleProofReferenceSchema,
  completionSequence: z.number().int().positive(), staticAnalysisSequence: z.number().int().positive(),
});

/** Provisional proof names no future outer artifact and remains bound to its original outer operation. */
const CapsuleBlockerProofSchema = z.discriminatedUnion('kind', [
  CapsuleBlockerSegmentSchema.extend({ kind: z.literal('accepted'),
    outerRecordSequence: z.number().int().positive(), settlementBundle: CapsuleProofReferenceSchema }).strict(),
  CapsuleBlockerSegmentSchema.extend({ kind: z.literal('provisional') }).strict(),
]);

/** A verification coordinate names immutable commits. Repository membership and ancestry require later Git observations. */
export const TaskVerificationCoordinateSchema = z.object({
  protocolVersion: z.literal('1'), taskId: SharedStableIdSchema, capsule: CapsuleIdentitySchema,
  repository: CapsuleAbsolutePathSchema,
  rootBaseCommit: CapsuleCommitSchema, diffBaseCommit: CapsuleCommitSchema, observedHeadCommit: CapsuleCommitSchema,
  blockers: z.array(CapsuleBlockerProofSchema),
}).strict();


/**
 * The repository that a capsule was compiled in.
 * `repository` is the canonical git common dir, and `checkout` is the canonical root of the work tree that prepare read.
 * `configDigest` is the digest of the config files at the checkout, so settlement can tell a changed config.
 */
export const CapsuleScopeSchema = z
  .object({
    repository: CapsuleAbsolutePathSchema,
    checkout: CapsuleAbsolutePathSchema,
    configDigest: KernelDigestSchema,
  })
  .strict();

/** The repository of a capsule, as {@link CapsuleScopeSchema} parses it. */
export type CapsuleScope = z.infer<typeof CapsuleScopeSchema>;

/**
 * The verification terms of one task, fixed when the capsule is compiled.
 * The tier and the boundary flag select the gates of the task, and the base names the start of its diff.
 * `baseCommit` is the commit of the base when the capsule was compiled. A capsule of an earlier compiler has none.
 * A task that names its own tier or base at claim time chooses what judges it.
 * Thus settlement reads the terms from the pinned capsule.
 */
export const CapsuleTaskVerificationSchema = z
  .object({
    riskTier: CapsuleRiskTierSchema,
    boundaryTouching: z.boolean(),
    baseRef: CapsuleBaseRefSchema,
    baseCommit: CapsuleCommitSchema.optional(),
  })
  .strict();

/**
 * A full local branch ref under `refs/heads/`. The name holds no `..`, no `@` and no whitespace, so it never names a range or a revision expression.
 * It is a pattern, not a refinement, so the JSON Schema projection carries the same rule.
 */
const CapsuleBranchRefSchema = z
  .string()
  .max(256)
  .regex(
    /^refs\/heads\/(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9._/+-]*$/,
    'an integration ref is a full ref under refs/heads/ that contains no ".." and uses only letters, digits and . _ / + -',
  );

/**
 * The integration terms of a capsule. `ref` is the full ref of the integration branch that prepare read from the workflow.
 * Settle requires each accepted task head to be an ancestor of the tip of this ref, and a passing suite for that tip.
 */
const CapsuleIntegrationTermSchema = z.object({ ref: CapsuleBranchRefSchema }).strict();

/**
 * The settlement terms for each batch of this capsule. The batch id is not here.
 * Settlement is idempotent on `(capsuleVersion, batchId)`, and a rejected batch resubmits as a new batch under the same terms.
 * A compiled `batchId` makes that resubmission the same key with a different request, which the claim refuses.
 */
export const CapsuleSettlementContractSchema = z
  .object({
    /** The tasks whose results settlement requires. Only a compiler 10 capsule with no task stage requires none, and the reference pass checks that rule. */
    requiredResults: z.array(SharedStableIdSchema),
    verificationMode: z.literal('immutable-task-diff-v1').optional(),
    skipPhases: z.array(z.string()).optional(),
    /**
     * Per-task verification terms, keyed by task id. The field is optional, because the contract derives for any kernel step.
     * A settlement that needs the terms of a task refuses a task without terms.
     */
    taskVerification: z.record(SharedStableIdSchema, CapsuleTaskVerificationSchema).optional(),
    /** The repository that the capsule was compiled in. A capsule of an earlier compiler has none. */
    scope: CapsuleScopeSchema.optional(),
    /**
     * The verification profile that prepare resolved at the checkout. Each gate of a segment runs and classifies with it.
     * One profile serves each task of the capsule. A capsule of an earlier compiler has none.
     */
    verificationProfile: VerificationProfileSchema.optional(),
    /** The approved content address of the profile. Older recorded capsules have no approval. */
    verificationProfileApproval: KernelDigestSchema.optional(),
    invariantPolicy: CapsuleInvariantPolicySchema.optional(),
    invariantPolicyApproval: KernelDigestSchema.optional(),
    /**
     * The integration terms. A capsule with a task stage pins its integration ref.
     * A document stage without tasks needs no integration ref.
     */
    integration: CapsuleIntegrationTermSchema.optional(),
  })
  .strict();

/** The whole compiled artifact. */
export const RemitCapsuleV1Schema = z
  .object({
    capsuleSchemaVersion: z.literal(CAPSULE_FORMAT_VERSION),
    identity: CapsuleIdentitySchema,
    intent: CapsuleIntentSchema,
    authority: RemitCapsuleAuthorityV1Schema,
    graph: CapsuleGraphSchema,
    contracts: CapsuleContractsSchema,
    knowledge: CapsuleKnowledgeSchema,
    executionProfile: CapsuleExecutionProfileSchema.optional(),
    provenance: CapsuleProvenanceSchema,
    settlementContract: CapsuleSettlementContractSchema,
  })
  .strict();

export type RemitCapsuleV1 = z.infer<typeof RemitCapsuleV1Schema>;

/** The JSON Schema projection of this contract, as the chokepoint types it. */
export type RemitCapsuleJsonSchema = ReturnType<
  typeof zodToJsonSchema<typeof RemitCapsuleV1Schema>
>;

/** The generated draft-2020-12 JSON Schema for a capsule. The same source gives identical bytes. */
export function remitCapsuleJsonSchema(): RemitCapsuleJsonSchema {
  return zodToJsonSchema(RemitCapsuleV1Schema);
}
