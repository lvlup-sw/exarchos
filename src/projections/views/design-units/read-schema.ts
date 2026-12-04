/**
 * The input and the output of `remit design`, the read verb of the design units.
 * A read names units by reference, or gives the context of a task or of files.
 * A read can also find units by text, or give the outline of a workflow.
 * A current read gives the live units of each workflow whose tasks reach a path, and a history read gives each version of a unit.
 * An export gives markdown from the units of one workflow.
 * Each read takes a token budget, a list of unit parts and the digest of an earlier answer.
 */
import { z } from 'zod';
import { EnvelopeSchema } from '../../../contract/schemas/envelope.js';

/** The four parts of a unit. Intent and decisions come from the plan, state and result come from the ledger. */
const DesignPartSchema = z.enum(['intent', 'decisions', 'state', 'result']);

/** The same values, in their order. */
export const DESIGN_PARTS = DesignPartSchema.options;

/** One part of a unit. */
export type DesignPart = z.infer<typeof DesignPartSchema>;

/** The reads of `remit design`. */
const DesignReadSchema = z.enum(['unit', 'context', 'find', 'outline', 'current', 'history', 'export']);

/** The same values, in their order. */
export const DESIGN_READS = DesignReadSchema.options;

/** One read of `remit design`. */
export type DesignRead = z.infer<typeof DesignReadSchema>;

/** The two exports: the decisions of a workflow, or its whole record. */
const DesignExportSchema = z.enum(['decisions', 'record']);

/** One export of `remit design`. */
export type DesignExport = z.infer<typeof DesignExportSchema>;

/**
 * The response ceiling of the action in estimated output tokens. A caller budget stays below it.
 * The list of the units left out counts against it too, so dispatch never caps the answer.
 */
export const DESIGN_ECONOMY_BUDGET_TOKENS = 16000;

/** The largest budget that a caller can ask for. The rest of the ceiling holds the envelope and the list of the units left out. */
export const DESIGN_MAX_BUDGET_TOKENS = 14000;

/** The budget of a read that names none. */
export const DESIGN_DEFAULT_BUDGET_TOKENS = 6000;

/**
 * The arguments of `remit design`. One of `id`, `taskId`, `files`, `query`, `current`, `history` and `export` names the read.
 * A workflow alone asks for its outline.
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
  current: z.boolean().optional()
    .describe('With path: the live units of each local workflow whose tasks touch a file under the path, newest workflow first'),
  path: z.string().min(1).max(1024).optional().describe('The path prefix of a current read. A prefix that ends with / names a directory'),
  history: z.string().min(1).max(512).optional()
    .describe('A unit reference <feature>#<id>. The answer is each version of the unit and each ledger row that changed its state'),
  export: DesignExportSchema.optional()
    .describe('With featureId: markdown from the units of the newest design version. decisions gives the decisions, record gives each unit'),
  budget: z.number().int().min(1).max(DESIGN_MAX_BUDGET_TOKENS).optional()
    .describe(`The token budget of the units. The default is ${DESIGN_DEFAULT_BUDGET_TOKENS}. The answer names each unit that it left out`),
  parts: z.array(DesignPartSchema).min(1).max(DESIGN_PARTS.length).optional()
    .describe('The parts of each unit to return: intent, decisions, state, result. The default is all four'),
  ifDigest: z.string().min(1).max(100).optional().describe('The digest of an earlier answer. The same answer returns unchanged: true'),
  limit: z.number().int().min(1).max(200).optional().describe('The largest number of hits of a find. The default is 20'),
}).strict();

/** The parsed arguments of `remit design`. */
export type DesignArguments = z.infer<typeof DesignArgumentsSchema>;

/** The state part of a unit: its newest state and the ledger row that set it. The result part is the newest result that settle wrote. */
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

/**
 * The ledger row of one state, one result or one related row of a unit. A row that holds an agent id or a source gives them.
 * A `deviation.decided` row also gives the actor, the decision and the reason of the decider.
 */
const StateTriggerSchema = z.object({
  streamId: z.string(),
  sequence: z.number(),
  eventType: z.string(),
  agentId: z.string().optional(),
  source: z.string().optional(),
  actor: z.string().optional(),
  decision: z.string().optional(),
  reason: z.string().optional(),
}).strict();

/**
 * One change of the state of a unit and the ledger row that made it.
 * A `superseded` change also holds `supersededBy`: the reference of each unit of the later workflow that replaced the unit.
 */
const StateChangeSchema = z.object({
  state: z.string(),
  timestamp: z.string(),
  trigger: StateTriggerSchema,
  supersededBy: z.array(z.string()).optional(),
}).strict();

/** Who made a decision: the person, who approved its default or answered it, or the agent, to whom the person delegated it. */
const DecisionActorSchema = z.object({ kind: z.enum(['person', 'agent']), status: z.string() }).strict();

/** One result of a unit and the settlement row that set it. */
const ResultChangeSchema = z.object({ result: z.record(z.string(), z.unknown()), timestamp: z.string(), trigger: StateTriggerSchema }).strict();

/** One related row of a unit: a decision row or a revision row of a settle call. It did not change the state of the unit. */
const RelatedChangeSchema = z.object({ timestamp: z.string(), trigger: StateTriggerSchema }).strict();

/**
 * One version of a unit in a history read: the unit, each change of its state, and the actor of a decision.
 * `related` holds each decision row and revision row of a settle call that names the unit, apart from the changes of its state.
 * With the result part, `results` holds each result that a settlement set, oldest first.
 */
const DesignUnitVersionSchema = DesignUnitViewSchema.extend({
  designVersion: z.number(),
  changes: z.array(StateChangeSchema),
  related: z.array(RelatedChangeSchema),
  results: z.array(ResultChangeSchema).optional(),
  actor: DecisionActorSchema.optional(),
}).strict();

/** One unit that an export holds, by reference and digest. */
const ExportedUnitSchema = z.object({ reference: z.string(), digest: z.string() }).strict();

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

/**
 * The pointer to the file of the record, in place of the unit text, when the file read is cheaper.
 * `reason` is `small-record` for a record under 4 KB, or `large-answer` for an answer of more than half of the record.
 */
const FileReadSchema = z.object({
  path: z.string(),
  digest: z.string(),
  bytes: z.number(),
  answerBytes: z.number(),
  reason: z.enum(['small-record', 'large-answer']),
}).strict();

/**
 * One stream that a read touches whose unit store is not complete: the fold did not read one of its prepared records.
 * `capsuleVersion` and `reason` name the first record that the fold did not read. The answer can lack units of this stream.
 */
const IncompleteStreamSchema = z.object({
  streamId: z.string(),
  capsuleVersion: z.number().nullable(),
  reason: z.string(),
}).strict();

/** The answer of a read whose digest is the digest that the caller gave. */
const UnchangedSchema = z.object({
  read: DesignReadSchema,
  digest: z.string(),
  unchanged: z.literal(true),
  incomplete: z.array(IncompleteStreamSchema).optional(),
}).strict();

/**
 * The answer of a read. A unit, context and current read return units, a find and an outline return heads.
 * A history read returns versions. An export returns markdown and the units that it holds.
 * When the file read is cheaper, the answer holds `fileRead`. Each unit then has no intent, and an export has no markdown.
 *
 * `incomplete` names each touched stream whose unit store is not complete. An answer with it is not a complete answer.
 */
const AnswerSchema = z.object({
  read: DesignReadSchema,
  digest: z.string(),
  empty: z.boolean(),
  message: z.string().optional(),
  units: z.array(DesignUnitViewSchema).optional(),
  heads: z.array(DesignUnitHeadSchema).optional(),
  versions: z.array(DesignUnitVersionSchema).optional(),
  export: DesignExportSchema.optional(),
  markdown: z.string().optional(),
  exported: z.array(ExportedUnitSchema).optional(),
  fileRead: FileReadSchema.optional(),
  omitted: z.array(OmittedUnitSchema),
  missing: z.array(z.string()).optional(),
  incomplete: z.array(IncompleteStreamSchema).optional(),
  budget: z.object({ tokens: z.number(), used: z.number() }).strict(),
}).strict();

/** `design` success: the answer, or `unchanged` when the digest matches. */
export const DesignOutputSchema = EnvelopeSchema(z.union([AnswerSchema, UnchangedSchema]));

/** One unit of an answer. */
export type DesignUnitView = z.infer<typeof DesignUnitViewSchema>;

/** One version of a history read. */
export type DesignUnitVersion = z.infer<typeof DesignUnitVersionSchema>;

/** One change of state of a history read. */
export type DesignStateChange = z.infer<typeof StateChangeSchema>;

/** One result of a history read. */
export type DesignResultChange = z.infer<typeof ResultChangeSchema>;

/** One related row of a history read. */
export type DesignRelatedChange = z.infer<typeof RelatedChangeSchema>;

/** The pointer to the file of the record. */
export type DesignFileRead = z.infer<typeof FileReadSchema>;

/** One touched stream whose unit store is not complete. */
export type DesignIncompleteStream = z.infer<typeof IncompleteStreamSchema>;

/** One head of an answer. */
export type DesignUnitHead = z.infer<typeof DesignUnitHeadSchema>;
