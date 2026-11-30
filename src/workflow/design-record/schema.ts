/** The closed file format for an authored plan. Graph rules belong to the snapshot validators. */
import { z } from 'zod';
import { AuthoredPolicyCheckSchema } from '../../contract/capsule/invariant-policy.js';
import { CapsuleKnowledgeSliceSchema } from '../../contract/capsule/exarchos-capsule.js';
import { SharedStableIdSchema } from '../../contract/ir/admission-ir.js';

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

export const DesignPlanSchema = z.object({
  version: z.literal(1),
  workflow: DesignWorkflowSchema.optional(),
  requirements: unique(RequirementSchema).min(1),
  tasks: z.array(DesignTaskSchema).min(1).refine(
    (tasks) => new Set(tasks.map((task) => task.id)).size === tasks.length,
    'Repeated task id',
  ),
}).strict();

export type DesignTask = z.infer<typeof DesignTaskSchema>;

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
  readonly tasks: readonly (Immutable<DesignTask> & { readonly span: SourceSpan })[];
  readonly definitions: readonly RequirementDefinition[];
  readonly planSpan: SourceSpan;
}

export type DesignRecordReadResult =
  | { readonly kind: 'legacy'; readonly reference: string }
  | { readonly kind: 'invalid'; readonly reference: string; readonly message: string }
  | { readonly kind: 'typed'; readonly snapshot: DesignRecordSnapshot };
