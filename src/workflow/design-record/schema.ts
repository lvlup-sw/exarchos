/** The closed file format for an authored plan. Graph rules belong to the snapshot validators. */
import { z } from 'zod';
import { AuthoredPolicyCheckSchema } from '../../contract/capsule/invariant-policy.js';
import { CapsuleKnowledgeSliceSchema } from '../../contract/capsule/remit-capsule.js';
import { SharedStableIdSchema } from '../../contract/capsule/stable-id.js';
import { CHECK_CASES_MAX, CheckCaseSchema, CheckDomainPairSchema } from './decision-check.js';

const TextSchema = z.string().refine((value) => value.trim().length > 0, 'Expected nonempty text');
const RequirementSchema = z.string().regex(/^DR-[1-9][0-9]*$/);
const FileSchema = TextSchema.refine(
  (value) => !value.startsWith('/') && !/^[A-Za-z]:/.test(value)
    && !value.includes('\\') && !value.includes('\0')
    && value.split('/').every((part) => part !== '..'),
  'Expected a relative POSIX file path',
);

/** Reject repeated array values without changing their spelling or order. */
function unique<T extends z.ZodType>(item: T) {
  return z.array(item).refine((items) => new Set(items).size === items.length, 'Repeated array value');
}

/**
 * A reference to a unit of a design: the feature, a hash, the unit id, and an optional design version.
 * Only the form is checked here. A later check finds the named unit.
 */
const UnitReferenceSchema = z.string().max(512).regex(
  /^[A-Za-z0-9][A-Za-z0-9._:-]*#[A-Za-z0-9][A-Za-z0-9._:-]*(?:@[1-9][0-9]*)?$/,
  'Expected a unit reference <feature>#<id> or <feature>#<id>@<version>',
);

/** The reference of one unit of a design version: `<feature>#<id>@<design version>`. */
export function designUnitReference(feature: string, id: string, designVersion: number): string {
  return `${feature}#${id}@${designVersion}`;
}

/**
 * One entry of the requirement list: the id, or an object with the id and the units of earlier workflows that it supersedes.
 * The object form is optional, so a plan with a list of ids keeps its meaning.
 */
const RequirementEntrySchema = z.union([
  RequirementSchema,
  z.object({ id: RequirementSchema, supersedes: unique(UnitReferenceSchema).min(1) }).strict(),
]);

/** The id of one requirement entry. */
export function requirementIdOf(entry: z.infer<typeof RequirementEntrySchema>): string {
  return typeof entry === 'string' ? entry : entry.id;
}

export const DesignTaskSchema = z.object({
  id: SharedStableIdSchema,
  title: TextSchema,
  implements: unique(RequirementSchema),
  blockedBy: unique(SharedStableIdSchema),
  files: unique(FileSchema).min(1),
  testFiles: unique(FileSchema),
  riskTier: z.enum(['low', 'medium', 'high']),
  boundaryTouching: z.boolean(),
  testLayer: z.enum(['acceptance', 'integration', 'unit', 'property']),
  acceptance: unique(TextSchema).min(1),
  instructions: TextSchema,
  parallelizable: z.boolean(),
  knowledgeSlice: CapsuleKnowledgeSliceSchema.optional(),
  policyChecks: z.array(AuthoredPolicyCheckSchema).max(16).optional(),
  supersedes: unique(UnitReferenceSchema).optional(),
}).strict().superRefine((task, ctx) => {
  for (const [key, values] of Object.entries(task.knowledgeSlice ?? {})) {
    if (values.some(value => !value.trim() || Buffer.byteLength(value, 'utf8') > 512)) {
      ctx.addIssue({ code: 'custom', path: ['knowledgeSlice', key], message: 'Knowledge references require nonblank text within 512 UTF-8 bytes' });
    }
  }
  if (task.riskTier === 'high' && task.testFiles.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['testFiles'], message: 'High-risk tasks require test files' });
  }
});

/**
 * The workflow block of a typed plan. Bootstrap writes these facts into the compatibility patch, and the prefix walk and the stage path read them.
 * `track` selects the track of a debug or refactor workflow. `synthesisPolicy` selects whether a oneshot or a debug hotfix reaches synthesize.
 * The other fields name the facts that the bootstrap prefix of a debug or refactor workflow requires.
 * The block is optional, so a plan that a feature workflow approved before it existed keeps its meaning.
 */
export const DesignWorkflowSchema = z.object({
  track: z.enum(['polish', 'overhaul', 'thorough', 'hotfix']).optional(),
  synthesisPolicy: z.enum(['never', 'always', 'on-request']).optional(),
  symptom: TextSchema.optional(),
  rcaPath: FileSchema.optional(),
  fixDesignPath: FileSchema.optional(),
  scopeAssessment: TextSchema.optional(),
}).strict();

/** The workflow block of a typed plan, as {@link DesignWorkflowSchema} parses it. */
export type DesignWorkflow = z.infer<typeof DesignWorkflowSchema>;

/** The largest decision text, in UTF-8 bytes. A bound decision of a capsule holds at most this text. */
const DECISION_TEXT_MAX_BYTES = 4096;

/**
 * The closed form of the check of a decision. A `testgen` check holds two domains and a table of cases. A `test` check holds a test path.
 * The plan check applies the rules over the values of a table.
 */
export const DesignDecisionCheckSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('testgen'), domain: CheckDomainPairSchema, cases: z.array(CheckCaseSchema).max(CHECK_CASES_MAX) }),
  z.strictObject({ kind: z.literal('test'), path: FileSchema }),
]);

/**
 * The closed form of one decision entry. The keys and their types are strict.
 * The status and the answer are optional here, so that the plan check names the entry that omits them.
 */
export const DesignDecisionShapeSchema = z.object({
  id: SharedStableIdSchema,
  question: TextSchema,
  default: TextSchema,
  status: z.enum(['approved', 'answered', 'delegated']).optional(),
  answer: TextSchema.optional(),
  appliesTo: unique(SharedStableIdSchema),
  round: z.union([z.literal(1), z.literal(2)]),
  supersedes: unique(UnitReferenceSchema).optional(),
  check: DesignDecisionCheckSchema.optional(),
}).strict();

/** The decision fields that the bound text and the delegated statement read. */
type DecisionText = Pick<z.infer<typeof DesignDecisionShapeSchema>, 'id' | 'question' | 'default' | 'status' | 'answer'>;

/** The bound text of an approved or answered decision: the id, the question, and the answer or the approved default. */
export function boundDecisionText(decision: DecisionText): string {
  return `${decision.id}: ${decision.question}\n${decision.status === 'answered' ? decision.answer ?? '' : decision.default}`;
}

/** The statement of a delegated decision: the question and the default. */
export function delegatedDecisionStatement(decision: DecisionText): string {
  return `${decision.question}\nDefault: ${decision.default}`;
}

/**
 * One complete decision. It has a status, an `answered` decision has an answer,
 * and each text is at most {@link DECISION_TEXT_MAX_BYTES} UTF-8 bytes.
 * The text that prepare binds from the decision is also at most {@link DECISION_TEXT_MAX_BYTES} UTF-8 bytes.
 */
export const DesignDecisionSchema = DesignDecisionShapeSchema.superRefine((decision, ctx) => {
  if (decision.status === undefined) {
    ctx.addIssue({ code: 'custom', path: ['status'], message: 'A decision requires a status' });
  }
  if (decision.status === 'answered' && decision.answer === undefined) {
    ctx.addIssue({ code: 'custom', path: ['answer'], message: 'An answered decision requires an answer' });
  }
  for (const key of ['question', 'default', 'answer'] as const) {
    const text = decision[key];
    if (text !== undefined && Buffer.byteLength(text, 'utf8') > DECISION_TEXT_MAX_BYTES) {
      ctx.addIssue({ code: 'custom', path: [key], message: `Decision text exceeds ${DECISION_TEXT_MAX_BYTES} UTF-8 bytes` });
    }
  }
  if (decision.status === 'approved' || (decision.status === 'answered' && decision.answer !== undefined)) {
    if (Buffer.byteLength(boundDecisionText(decision), 'utf8') > DECISION_TEXT_MAX_BYTES) {
      ctx.addIssue({ code: 'custom', path: [], message: `Bound decision text exceeds ${DECISION_TEXT_MAX_BYTES} UTF-8 bytes` });
    }
  }
  if (decision.status === 'delegated' && Buffer.byteLength(delegatedDecisionStatement(decision), 'utf8') > DECISION_TEXT_MAX_BYTES) {
    ctx.addIssue({ code: 'custom', path: [], message: `Delegated decision statement exceeds ${DECISION_TEXT_MAX_BYTES} UTF-8 bytes` });
  }
});

export const DesignPlanSchema = z.object({
  version: z.literal(1),
  workflow: DesignWorkflowSchema.optional(),
  requirements: z.array(RequirementEntrySchema).min(1).refine(
    (entries) => new Set(entries.map(requirementIdOf)).size === entries.length,
    'Repeated array value',
  ),
  tasks: z.array(DesignTaskSchema).min(1).refine(
    (tasks) => new Set(tasks.map((task) => task.id)).size === tasks.length,
    'Repeated task id',
  ),
  decisions: z.array(DesignDecisionShapeSchema).optional(),
}).strict();

export type DesignTask = z.infer<typeof DesignTaskSchema>;

/** One decision entry as the reader keeps it. The plan check refuses an entry that is not complete. */
export type DesignDecision = z.infer<typeof DesignDecisionShapeSchema>;

/** Offsets count UTF-16 code units, with an exclusive end. Lines start at one. */
export interface SourceSpan {
  readonly start: number;
  readonly end: number;
  readonly startLine: number;
  readonly endLine: number;
}

export interface RequirementDefinition {
  readonly id: string;
  readonly title: string;
  readonly span: SourceSpan;
  readonly bodySpan: SourceSpan;
}

type Immutable<T> = T extends readonly (infer V)[] ? readonly Immutable<V>[]
  : T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;

export interface DesignRecordSnapshot {
  readonly reference: string;
  readonly digest: string;
  readonly rawBytes: readonly number[];
  readonly version: 1;
  /** The workflow block of the plan. It is absent when the plan states none. */
  readonly workflow?: Immutable<DesignWorkflow>;
  readonly requirements: readonly string[];
  /** The requirements that supersede units of earlier workflows. It is absent when no requirement supersedes a unit. */
  readonly requirementSupersedes?: readonly { readonly id: string; readonly supersedes: readonly string[] }[];
  readonly tasks: readonly (Immutable<DesignTask> & { readonly span: SourceSpan })[];
  /** The decisions of the plan. It is absent when the plan has no decisions list. */
  readonly decisions?: readonly (Immutable<DesignDecision> & { readonly span: SourceSpan })[];
  readonly definitions: readonly RequirementDefinition[];
  readonly planSpan: SourceSpan;
}

export type DesignRecordReadResult =
  | { readonly kind: 'untyped'; readonly reference: string }
  | { readonly kind: 'invalid'; readonly reference: string; readonly message: string }
  | { readonly kind: 'typed'; readonly snapshot: DesignRecordSnapshot };
