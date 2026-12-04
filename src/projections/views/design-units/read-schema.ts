/**
 * The input and the output of `remit design`, the read verb of the design units.
 * A read names units by reference, or gives the context of a task or of files.
 * A read can also find units by text, or give the outline of a workflow.
 * Each read takes a token budget, a list of unit parts and the digest of an earlier answer.
 */
import { z } from 'zod';
import { EnvelopeSchema } from '../../../contract/schemas/envelope.js';

/** The four parts of a unit. Intent and decisions come from the plan, state and result come from the ledger. */
export const DESIGN_PARTS = ['intent', 'decisions', 'state', 'result'] as const;

/** One part of a unit. */
export type DesignPart = (typeof DESIGN_PARTS)[number];

/** The reads of `remit design`. */
export const DESIGN_READS = ['unit', 'context', 'find', 'outline'] as const;

/** One read of `remit design`. */
export type DesignRead = (typeof DESIGN_READS)[number];

/** The response ceiling of the action in estimated output tokens. A caller budget stays below it, so dispatch never caps the answer. */
export const DESIGN_ECONOMY_BUDGET_TOKENS = 16000;

/** The largest budget that a caller can ask for. The rest of the ceiling holds the envelope and the list of the units left out. */
export const DESIGN_MAX_BUDGET_TOKENS = 14000;

/** The budget of a read that names none. */
export const DESIGN_DEFAULT_BUDGET_TOKENS = 6000;

/**
 * The arguments of `remit design`. One of `id`, `taskId`, `files` and `query` names the read. A workflow alone asks for its outline.
 * The task field is `taskId`, because dispatch removes a field named `task` as the request of a long-running task.
 */
export const DesignArgumentsSchema = z.object({
  id: z.array(z.string().min(1).max(512)).min(1).max(50).optional()
    .describe('Unit references <feature>#<id> or <feature>#<id>@<version>. A reference with no version names the newest one'),
  featureId: z.string().min(1).max(200).optional().describe('The workflow. Alone, it asks for the outline of its newest design version'),
  taskId: z.string().min(1).max(200).optional().describe('A task id of the workflow. The answer is the task, its requirements and its decisions'),
  files: z.array(z.string().min(1).max(1024)).min(1).max(100).optional()
    .describe('Repository paths. The answer is each live task that touches one, with its requirements and its decisions'),
  query: z.string().min(1).max(512).optional().describe('Terms to find in the title and the text of the units'),
  budget: z.number().int().min(1).max(DESIGN_MAX_BUDGET_TOKENS).optional()
    .describe(`The token budget of the units. The default is ${DESIGN_DEFAULT_BUDGET_TOKENS}. The answer names each unit that it left out`),
  parts: z.array(z.enum(DESIGN_PARTS)).min(1).max(DESIGN_PARTS.length).optional()
    .describe('The parts of each unit to return: intent, decisions, state, result. The default is all four'),
  ifDigest: z.string().min(1).max(100).optional().describe('The digest of an earlier answer. The same answer returns unchanged: true'),
  limit: z.number().int().min(1).max(200).optional().describe('The largest number of hits of a find. The default is 20'),
}).strict();

/** The parsed arguments of `remit design`. */
export type DesignArguments = z.infer<typeof DesignArgumentsSchema>;

/** The state part of a unit: its newest state and the ledger row that set it. */
const UnitStatePartSchema = z.object({
  state: z.string(),
  timestamp: z.string(),
  trigger: z.object({ streamId: z.string(), sequence: z.number(), eventType: z.string() }).strict(),
}).strict();

/** One decision that reaches a unit, by reference. */
const UnitDecisionRefSchema = z.object({ reference: z.string(), status: z.string() }).strict();

/** One unit of an answer, with the parts that the caller asked for. */
const DesignUnitViewSchema = z.object({
  reference: z.string(),
  kind: z.string(),
  title: z.string(),
  digest: z.string(),
  size: z.number(),
  intent: z.record(z.string(), z.unknown()).optional(),
  decisions: z.array(UnitDecisionRefSchema).optional(),
  state: UnitStatePartSchema.nullable().optional(),
  result: z.record(z.string(), z.unknown()).nullable().optional(),
}).strict();

/** One unit of an answer as a head. */
const DesignUnitHeadSchema = z.object({
  reference: z.string(),
  kind: z.string(),
  title: z.string(),
  digest: z.string(),
  state: z.string().nullable(),
  size: z.number(),
}).strict();

/** One unit that the budget left out, with its estimated tokens. */
const OmittedUnitSchema = z.object({ reference: z.string(), tokens: z.number() }).strict();

/** The answer of a read whose digest is the digest that the caller gave. */
const UnchangedSchema = z.object({
  read: z.enum(DESIGN_READS),
  digest: z.string(),
  unchanged: z.literal(true),
}).strict();

/** The answer of a read. A unit read and a context read return units, a find and an outline return heads. */
const AnswerSchema = z.object({
  read: z.enum(DESIGN_READS),
  digest: z.string(),
  empty: z.boolean(),
  message: z.string().optional(),
  units: z.array(DesignUnitViewSchema).optional(),
  heads: z.array(DesignUnitHeadSchema).optional(),
  omitted: z.array(OmittedUnitSchema),
  missing: z.array(z.string()).optional(),
  budget: z.object({ tokens: z.number(), used: z.number() }).strict(),
}).strict();

/** `design` success: the answer, or `unchanged` when the digest matches. */
export const DesignOutputSchema = EnvelopeSchema(z.union([AnswerSchema, UnchangedSchema]));

/** One unit of an answer. */
export type DesignUnitView = z.infer<typeof DesignUnitViewSchema>;

/** One head of an answer. */
export type DesignUnitHead = z.infer<typeof DesignUnitHeadSchema>;
