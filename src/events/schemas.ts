/**
 * The built-in event catalog and its payload schemas.
 * The name grammar re-exports its regex for the event-grammar conformance check.
 */
import * as path from 'node:path';
import { z } from 'zod';
import { DurableWorkflowTypeSchema } from '../workflow/schemas.js';
import { DoctorOutputSchema } from '../verbs/doctor/schema.js';
import { SETTLEMENT_OUTCOMES } from '../verbs/settle/adjudicate.js';
import { ReconcilePlanSchema, ReconcileResultSchema } from '../dispatch/core/onboarding/types.js';
import {
  AdmissionEvidenceV1Schema,
  ContentDigestV1Schema,
  EvidenceIdSchema,
  OperationIdSchema,
  PhaseAttemptIdSchema,
} from '../workflow/admission/types.js';
import { ANNOTATED_EVENTS } from './event-annotations.js';
import { BUNDLE_REF_FIELD, BundleRefV1Schema } from './bundle/digest-references.js';
import { deriveEmissionRegistry } from './event-registration.js';

/** The gate runner records this evidence for settlement. */
export const INTERNAL_ADMISSION_EVENT_TYPES = [
  'admission.evidence-recorded',
] as const;
/**
 * Lists events that only their handlers can write. The prepared record pins the capsule digest.
 * Execution events require verified custody. Task completion requires a passing static-analysis gate.
 * Settle owns task failures, stage retries, and deviation decisions.
 */
export const INTERNAL_EXECUTION_LEDGER_EVENT_TYPES: readonly [
  'orchestrate.intent_executed',
  'execution.settled',
  'workflow.prepared',
  'deviation.proposed',
  'deviation.decided',
  'design.revised',
  'capsule.recompiled',
  'task.completed',
  'task.failed',
  'workflow.fix-cycle',
] = [
  'orchestrate.intent_executed',
  'execution.settled',
  'workflow.prepared',
  'deviation.proposed',
  'deviation.decided',
  'design.revised',
  'capsule.recompiled',
  'task.completed',
  'task.failed',
  'workflow.fix-cycle',
];

/**
 * Server-owned gate signals. The gate handlers write `gate.executed` through the store, and
 * `task_complete` reads it as proof that a gate ran. A generic append of it can fake a gate run.
 * The type is already in `EventTypes`, so this list only reserves it.
 */
export const INTERNAL_GATE_SIGNAL_EVENT_TYPES: readonly ['gate.executed'] = ['gate.executed'];
/**
 * The event types that settlement reads as inputs of its verdict. A generic append of one of them
 * can fake a verdict, so each one must be in the reserved append registry. A test holds that rule.
 * An evidence citation resolves only to an `admission.evidence-recorded` gate row. `task_complete`
 * reads `gate.executed` inside the segment that settle runs.
 */
export const SETTLEMENT_VERDICT_INPUT_EVENT_TYPES: readonly EventType[] = [
  'admission.evidence-recorded',
  'gate.executed',
  'task.completed',
  'task.failed',
  'workflow.fix-cycle',
  'workflow.prepared',
  'design.revised',
  'deviation.proposed',
  'deviation.decided',
  'execution.settled',
  'capsule.recompiled',
];
export const EventTypes = [
  'workflow.started',
  'task.assigned',
  'task.completed',
  'task.failed',
  'gate.executed',
  'state.patched',
  'workflow.transition',
  'workflow.fix-cycle',
  'eval.run.started',
  'eval.case.completed',
  'eval.run.completed',
  'eval.judge.calibrated',
  'diagnostic.executed',
  /**
   * The two-event onboard contract. `onboard.requested` records the reconcile plan before the
   * reconcile runs. `onboard.executed` records the result after it succeeds.
   */
  'onboard.requested',
  'onboard.executed',
  'command.resolved',
  /**
   * Prepare records the entry stage. Settle records each admitted move and freezes the new
   * stage's resolved obligations. `phase.exited` carries the aggregate gate status.
   */
  'phase.entered',
  'phase.exited',
  /**
   * The dispatch workspace resolver records which source supplied a missing `featureId`.
   */
  'workspace.resolved',
  /**
   * The elicitation hand-off in form mode, on the per-operation stream `elicitation/<operationId>`.
   * `requested` lands before the `elicitation/create` round trip. `fulfilled` lands after the client
   * returns a value.
   */
  'elicitation.requested',
  'elicitation.fulfilled',
  /**
   * Emitted when the client returns `value === undefined` (decline or cancel). It keeps a refusal
   * apart from a fulfilled round trip.
   */
  'elicitation.declined',
  /**
   * The `feedback` action emits it when an agent or an operator files a friction
   * report. It lands on the shared `meta/feedback` stream, so reports are queryable across workflows.
   */
  'feedback.recorded',
  /**
   * Durable projection health on the singleton `meta/projection-health` stream. `projection.degraded`
   * records that the worst projection cursor of a stream disagrees with its durable event tail.
   * `projection.recovered` records that the stream caught the tail again. An append to the observed
   * stream moves its tail, so these events never go there. The idempotency key is the cursor and tail
   * pair. `workflow.projection_degraded` is a different fault: a rehydration fallback.
   */
  'projection.degraded',
  'projection.recovered',
  /**
   * The two-event `export` contract. `export.requested` holds the resolved destination path and comes
   * before the zip write outside `.remit/`. `export.executed` holds the content hash of the bundle.
   * After a crash between the two, the next run checks the zip and the hash, then emits again or
   * writes again. The payload `idempotencyKey` collapses a retry of the same export.
   */
  'export.requested',
  'export.executed',
  /**
   * A handler broke its emission contract: a declared event did not land, or an event landed
   * although its registration says that nothing emits it. The post-dispatch verifier appends it.
   * A violation is a Remit bug, so it is a recorded fact and not an error that the caller sees.
   */
  'emission.violated',
  /** The internal evidence ledger used by settle. */
  ...INTERNAL_ADMISSION_EVENT_TYPES,
  /**
   * The operation record of the bounded action executor. It is appended under the caller
   * `operationId` on the committed path and on the failed path, so a failed segment leaves a fact.
   */
  'orchestrate.intent_executed',
  /**
   * The settlement record: one batch of claims, adjudicated against the capsule pinned at compile
   * time. It is appended for every outcome (settled, rejected, or held for a deviation), so the next
   * call can read why a batch failed.
   */
  'execution.settled',
  /**
   * The compilation record: one capsule, with its bytes in custody and its digest pinned. Settlement
   * adjudicates a capsule only against this record.
   */
  'workflow.prepared',
  /**
   * The decision facts of the divergence loop. A held batch leaves one proposal for each deviation.
   * The settle call that decides the batch leaves one decision for each proposal.
   */
  'deviation.proposed',
  'deviation.decided',
  /**
   * The design revision fact. A decision round that accepts a material deviation leaves one row.
   * The row links the prior design version to the next one, and it rewrites no earlier row.
   */
  'design.revised',
  /**
   * The recompile fact. The first prepare after a design revision leaves one row, in the commit of
   * its capsule. The row names the unfinished tasks that the revision invalidated.
   */
  'capsule.recompiled',
] as const;

export type EventType = typeof EventTypes[number];

const BUILT_IN_EVENT_TYPES = new Set<string>(EventTypes);

export { EVENT_NAME_PATTERN } from './event-name.js';

/** Returns each declared event type in registry order. */
export function getValidEventTypes(): string[] {
  return Object.keys(EVENT_EMISSION_REGISTRY);
}

/** Whether a name is a built-in event type. */
export function isBuiltInEventType(name: string): boolean {
  return BUILT_IN_EVENT_TYPES.has(name);
}

/**
 * Where an event comes from. `planned` has a schema and no emitter yet. `retired` keeps its schema
 * and type-map entry for replay, and nothing emits it. A `retired` event never appears in `autoEmits`.
 */
export type EventEmissionSource = 'auto' | 'model' | 'hook' | 'planned' | 'retired';

/**
 * The emission source of every registered event type.
 *
 * Each source derives from the tier and the lifecycle in `event-annotations.ts`, through
 * `resolveEmissionSource` in `event-registration.ts`. No source is authored here, so a source cannot
 * disagree with its tier. The registry is built from `EventTypes`, so its keys match the catalog.
 * {@link deriveEmissionRegistry} fails closed at load on an empty population or an unannotated type.
 */
export const EVENT_EMISSION_REGISTRY: Record<EventType, EventEmissionSource> =
  deriveEmissionRegistry(EventTypes, ANNOTATED_EVENTS.registrationOf);

export const WorkflowEventBase = z.object({
  streamId: z.string().min(1).max(100),
  sequence: z.number().int().positive(),
  timestamp: z.string().datetime().default(() => new Date().toISOString()),
  type: z.string().min(1).refine(
    (t) => getValidEventTypes().includes(t),
    {
      error: (ctx) =>
        `Unknown event type: "${String(ctx.input)}". Valid types: built-in EventTypes + registered custom types`,
    },
  ),
  correlationId: z.string().max(200).optional(),
  causationId: z.string().max(200).optional(),
  /**
   * The dispatch correlation id. Each `dispatch()` call mints it, and `EventStore.append*` stamps it on
   * each event in the dispatch through AsyncLocalStorage. It is top-level, beside `correlationId`, for
   * the projections that read these keys. It is optional because callers can append outside a dispatch.
   */
  operationId: z.string().max(200).optional(),
  agentId: z.string().min(1).max(200).optional(),
  source: z.string().max(100).optional(),
  schemaVersion: z.string().min(1).max(20).default('1.0'),
  data: z.record(z.string(), z.unknown()).optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
});

/**
 * The harness ids of Remit. A detected coordinator and a claimed executor use this one vocabulary.
 * A test pins it to the names of the embedded runtime maps.
 */
export const HARNESS_IDS = ['generic', 'claude', 'codex', 'opencode', 'copilot', 'cursor'] as const;
export const HarnessIdSchema = z.enum(HARNESS_IDS);
export type HarnessId = z.infer<typeof HarnessIdSchema>;

/**
 * The executor that a settle batch claims: the harness, its version and the model of each task.
 * Remit does not verify it, and it does not change the verdict.
 */
export const SettlementExecutorSchema = z.object({
  harness: z.object({
    id: HarnessIdSchema,
    version: z.string().min(1).max(64).optional(),
  }).strict(),
  agentId: z.string().min(1).max(200).optional(),
  agentRole: z.string().min(1).max(64).optional(),
  models: z.array(z.object({
    taskId: z.string().min(1).max(256),
    model: z.string().min(1).max(128),
  }).strict()).min(1).max(256).optional(),
}).strict();
export type SettlementExecutor = z.infer<typeof SettlementExecutorSchema>;

export const WorkflowStartedData = z.object({
  featureId: z.string(),
  workflowType: DurableWorkflowTypeSchema,
  /**
   * The identity of the initial actionable phase entry. It is optional for streams older than v2.12.
   * Every new writer supplies it.
   */
  phaseAttemptId: PhaseAttemptIdSchema.optional(),
  designPath: z.string().optional(),
  /**
   * The oneshot synthesis policy chosen at init. The stream must persist it, or rehydration falls back
   * to the schema default `on-request`. Other workflow types do not set it.
   */
  synthesisPolicy: z.enum(['always', 'never', 'on-request']).optional(),
  /**
   * The repository identity, from `deriveRepoKey` on the server working directory at init. Older
   * events do not have it, and the pipeline projection treats an absent `repoRoot` as unscoped.
   */
  repoRoot: z.string().optional(),
  /** The harness that ran the bootstrap prepare, from its environment. It is absent when no harness is detected. */
  detectedHarness: HarnessIdSchema.optional(),
});

/** Only this exact start epoch gives the recorded entry phase authority. */
export const WORKFLOW_STARTED_SCHEMA_VERSION = '1.1';

/** The complete start contract requires envelope-aware validation for this epoch. */
export const WorkflowStartedV11Data = WorkflowStartedData.extend({
  initialPhase: z.string().min(1),
});
export type WorkflowStartedV11 = z.infer<typeof WorkflowStartedV11Data>;

export const TaskAssignedData = z.object({
  taskId: z.string().describe('Unique identifier for the task'),
  title: z.string().describe('Human-readable task title'),
  /**
   * The planned branch of the task. The harness creates the task worktree on this branch.
   */
  branch: z.string().optional().describe('Git branch for this task (planned). Optional.'),
  worktree: z.string().optional().describe('Path to the git worktree for isolation'),
  assignee: z.string().optional().describe('Agent or user assigned to this task'),
});
export const TaskCompletedData = z.object({
  taskId: z.string(),
  acceptanceTestRef: z.string().min(1).optional(),
  artifacts: z.array(z.string()).optional(),
  duration: z.number().optional(),
  evidence: z.object({
    type: z.enum(['test', 'build', 'typecheck', 'manual']),
    output: z.string(),
    passed: z.boolean(),
  }).optional(),
  verified: z.boolean().optional(),
  /** Provenance: the requirement ids that this task implements. */
  implements: z.array(z.string()).optional(),
  tests: z.array(z.object({ name: z.string(), file: z.string() })).optional(),
  files: z.array(z.string()).optional(),
});

export const TaskFailedData = z.object({
  taskId: z.string(),
  error: z.string().max(500),
  diagnostics: z.record(z.string(), z.unknown()).optional(),
});
export const GateExecutedData = z.object({
  gateName: z.string(),
  layer: z.string(),
  passed: z.boolean(),
  duration: z.number().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export const WorkflowTransitionData = z.object({
  from: z.string(),
  to: z.string(),
  trigger: z.string(),
  featureId: z.string(),
  /**
   * The identity allocated at the entry boundary. It is optional only for historical events. New
   * transition writes always carry it.
   */
  phaseAttemptId: PhaseAttemptIdSchema.optional(),
});

export const WorkflowFixCycleData = z.object({
  /** The stage that requested rework. Earlier rows used the parent compound state ID or omitted it. */
  compoundStateId: z.string().optional(),
  count: z.number().int(),
  featureId: z.string(),
});
export const EvalRunStartedData = z.object({
  runId: z.string().uuid(),
  suiteId: z.string(),
  layer: z.enum(['regression', 'capability', 'reliability']).optional(),
  trigger: z.enum(['ci', 'local', 'scheduled']),
  caseCount: z.number().int().nonnegative(),
});

export const EvalCaseCompletedData = z.object({
  runId: z.string().uuid(),
  caseId: z.string(),
  suiteId: z.string(),
  passed: z.boolean(),
  score: z.number().min(0).max(1),
  assertions: z.array(z.object({
    name: z.string(),
    type: z.string(),
    passed: z.boolean(),
    score: z.number().min(0).max(1),
    reason: z.string(),
  })).max(50),
  duration: z.number().int().nonnegative(),
});

export const EvalRunCompletedData = z.object({
  runId: z.string().uuid(),
  suiteId: z.string(),
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  avgScore: z.number().min(0).max(1),
  duration: z.number().int().nonnegative(),
  regressions: z.array(z.string()),
});

export const JudgeCalibratedDataSchema = z.object({
  skill: z.string(),
  rubricName: z.string(),
  split: z.enum(['validation', 'test']),
  tpr: z.number().min(0).max(1),
  tnr: z.number().min(0).max(1),
  accuracy: z.number().min(0).max(1),
  f1: z.number().min(0).max(1),
  tp: z.number().int().nonnegative(),
  fp: z.number().int().nonnegative(),
  tn: z.number().int().nonnegative(),
  fn: z.number().int().nonnegative(),
  goldStandardVersion: z.string(),
  rubricVersion: z.string(),
});

export const DiagnosticExecutedDataSchema = z.object({
  summary: DoctorOutputSchema.shape.summary,
  checkCount: z.number().int().nonnegative(),
  failedCheckNames: z.array(z.string()),
  /**
   * The names of the checks that reported a warning. The exit code does not carry a warning, so the
   * ledger needs the names. Older rows have only the failed names.
   */
  warningCheckNames: z.array(z.string()).optional(),
  durationMs: z.number().int().nonnegative(),
});
/**
 * The onboard trigger. `onboard` reconciles an existing repo, `onboard-new` scaffolds a new project,
 * and `doctor-fix` applies the doctor diff. All three run the same reconciler.
 */
const OnboardTriggerSchema = z.enum(['onboard', 'onboard-new', 'doctor-fix']);

/**
 * The durable intent, recorded before the reconcile runs. It carries the planned
 * {@link ReconcilePlan}, so the timeline keeps the intent after a crash. `idempotencyKey` collapses a
 * retry onto the same request.
 */
export const OnboardRequestedDataSchema = z.object({
  trigger: OnboardTriggerSchema,
  /** The structured reconcile plan (= the structured doctor diff). */
  plan: ReconcilePlanSchema,
  /** Stable key used to collapse retries onto the same logical request. */
  idempotencyKey: z.string().min(1),
});

/**
 * The result, recorded after the reconcile succeeds. It carries the {@link ReconcileResult}, the
 * `durationMs`, and the `idempotencyKey` of the paired `onboard.requested`.
 */
export const OnboardExecutedDataSchema = z.object({
  trigger: OnboardTriggerSchema,
  /** The outcome of applying the plan. */
  result: ReconcileResultSchema,
  /** Same key as the paired `onboard.requested` intent. */
  idempotencyKey: z.string().min(1),
  /** Wall-clock duration of the reconcile, in milliseconds. */
  durationMs: z.number().int().nonnegative(),
});
/**
 * The runtime resolver for test, typecheck and install emits `command.resolved`. It records the
 * source of each resolution. It is audit-only, and no state reducer folds it.
 *
 * The union discriminates on `source`, so the schema rejects a contradictory shape. Graceful-skip
 * logic relies on `source === 'unresolved'` with `command === null` and a non-empty `remediation`.
 */
const CommandResolvedBase = z.object({
  field: z.enum(['test', 'typecheck', 'install']),
  repoRoot: z.string().min(1),
});

export const CommandResolvedEventSchema = z.discriminatedUnion('source', [
  CommandResolvedBase.extend({
    /**
     * `toolchain-config` is the user `toolchains:` in `.remit.yml`. `task-runner` is Taskfile, just,
     * mise, or Makefile.
     */
    source: z.enum(['config', 'detection', 'override', 'toolchain-config', 'task-runner']),
    command: z.string().min(1),
    remediation: z.string().optional(),
  }),
  CommandResolvedBase.extend({
    source: z.literal('unresolved'),
    command: z.null(),
    remediation: z.string().min(1),
  }),
]);

/** Phase kinds recorded by phase entries, including stored merge entries. */
export const PhaseEnteredKindSchema = z.enum(['IMPLEMENT', 'PLAN', 'REVIEW', 'SYNTHESIZE', 'MERGE', 'GATHER']);

/** The gate resolver that produced the obligation of a `phase.entered` event. */
export const PhaseEnteredResolverSchema = z.enum([
  'verification-ladder',
  'plan-structure',
  'review-contract',
  'synthesis-readiness',
]);

export const ResolvedGateFamilySchema = z.enum(['ladder', 'plan', 'review', 'synthesis']);

/**
 * The POLA posture of a phase kind. It is inlined, so the event store does not import
 * `runtime/agents/spec.ts`. A drift-guard test pins it to the posture set of `KIND_OBLIGATIONS`.
 */
export const PhaseEnteredPostureSchema = z.enum(['read-only', 'task-isolated', 'shared-mutating']);

/**
 * The gate obligations resolved when prepare or settle enters a stage. Replay keeps the
 * recorded obligations after later policy edits.
 */
export const PhaseEnteredData = z.object({
  phase: z.string().min(1).describe('Lifecycle phase entered'),
  kind: PhaseEnteredKindSchema.describe('Phase kind whose obligation was resolved and frozen'),
  resolver: PhaseEnteredResolverSchema.nullable().describe(
    'Gate-resolver name that produced the obligation; null for a kind with no gates (GATHER)',
  ),
  resolvedGates: z
    .array(
      z.object({
        family: ResolvedGateFamilySchema.describe('ResolvedGate discriminant family'),
        gate: z
          .string()
          .min(1)
          .describe('Resolved gate identifier (vocabulary owned by phase-kind.ts / review-contract.ts)'),
      }),
    )
    .describe('The frozen ordered gate-set the phase must satisfy'),
  policySource: z
    .enum(['builtin', 'config'])
    .describe('Whether the obligation came from built-in policy or a .remit.yml overlay'),
  mode: z.enum(['audit', 'enforce']).describe('Resolved enforcement mode for the phase gate-set'),
  posture: PhaseEnteredPostureSchema.describe(
    'The kind POLA posture (trust tier) frozen at entry — the bundle minted by capabilities/resolver.ts is derived from this (DR-14)',
  ),
  /**
   * The planning depth of the feature, frozen at PLAN entry. Only the PLAN `phase.entered` has it.
   * When it is absent, the resolver uses `standard`. A test pins the inlined enum to `DesignDepth`.
   */
  designDepth: z
    .enum(['thin', 'standard', 'deep'])
    .optional()
    .describe('Feature planning depth frozen at PLAN entry (DR-3); absent ⇒ standard'),
  /**
   * The risk coordinate of the resolved gate-set, frozen with it, so a replay does not resolve again
   * from current state. `unknown` records that nobody classified the task. Older logs do not have it.
   */
  riskTier: z
    .enum(['low', 'medium', 'high', 'unknown'])
    .optional()
    .describe(
      'Risk tier the obligation was resolved at; "unknown" = no trustworthy claim (DR-10)',
    ),
  boundaryTouching: z
    .boolean()
    .optional()
    .describe('Boundary-touching flag the obligation was resolved at (DR-10)'),
});

export const PhaseExitedData = z.object({
  phase: z.string().min(1).describe('Lifecycle phase exited'),
  allRequiredGatesPassed: z
    .boolean()
    .describe('Aggregate status: did every required (enforce-mode) gate pass before advance'),
});

export const WorkspaceResolvedData = z.object({
  source: z.enum(['roots', 'cwd']),
  /** An absolute POSIX or Windows path, because both surfaces use `path.resolve()`. */
  path: z
    .string()
    .min(1)
    .refine(
      (p) => path.posix.isAbsolute(p) || path.win32.isAbsolute(p),
      { message: 'path must be absolute (POSIX or Windows)' },
    ),
  featureId: z.string().min(1),
});

/**
 * `dispatch/elicitation-dispatch.ts` emits it before the `elicitation/create` round trip.
 * `operationId` pairs it with `elicitation.fulfilled`. `field` is the missing required parameter.
 * `schema` is a JSON Schema fragment from `.pick({field: true})`. Its type is a loose record, so the
 * validator does not drift with each action schema.
 */
export const ElicitationRequestedData = z.object({
  operationId: z.string().min(1),
  field: z.string().min(1),
  schema: z.record(z.string(), z.unknown()),
});

/**
 * `dispatch/elicitation-dispatch.ts` emits it after the client returns a value. `operationId`
 * matches the request. `value` is `unknown`, because the caller supplies the schema.
 */
export const ElicitationFulfilledData = z.object({
  operationId: z.string().min(1),
  field: z.string().min(1),
  value: z.unknown(),
});

/**
 * Emitted after the round trip when the client returned `value === undefined` (decline or cancel).
 * It has the shape of {@link ElicitationFulfilledData} without `value`.
 */
export const ElicitationDeclinedData = z.object({
  operationId: z.string().min(1),
  field: z.string().min(1),
});
/**
 * An agent friction report. `sessionContext` records the workflow, action and error code.
 * Stored rows can hold the former `feedback.upstream` URL in `configuredEndpoint` and the result of its POST in `upstreamDelivered`.
 * A new row holds null and false, because the handler sends no report to a remote service.
 * The object is not strict, so an additive field keeps older rows valid.
 */
export const FeedbackRecordedData = z.object({
  message: z.string().min(1),
  sessionContext: z
    .object({
      workflow: z.string().optional(),
      action: z.string().optional(),
      errorCode: z.string().optional(),
    })
    .optional(),
  configuredEndpoint: z.string().nullable().optional(),
  upstreamDelivered: z.boolean().optional(),
});
/**
 * The durable intent before the zip write. `outputPath` is the resolved absolute destination, so the
 * timeline shows the target after a crash. `idempotencyKey` collapses a crash retry onto the same
 * request, and the emitter builds the storage key from it.
 */
export const ExportRequestedData = z.object({
  featureId: z.string().min(1).describe('The workflow/feature stream being exported'),
  outputPath: z
    .string()
    .min(1)
    .describe(
      'RESOLVED absolute destination path for the zip bundle — the intent recorded before the write (default ./<featureId>-export.zip, resolved by the handler before emit)',
    ),
  idempotencyKey: z
    .string()
    .min(1)
    .describe(
      'Stable key (INV-8) collapsing crash-retries of the same logical export onto one intent; a fresh export invocation mints a distinct key',
    ),
});

/**
 * The result after the zip write succeeds. The crash precheck compares `contentHash` with the zip on
 * disk. `missingArtifacts` lists referenced artifacts that were absent. `idempotencyKey` pairs it
 * with its `export.requested`.
 */
export const ExportExecutedData = z.object({
  featureId: z.string().min(1).describe('The workflow/feature stream that was exported'),
  outputPath: z.string().min(1).describe('Path the zip bundle was written to (matches the requested event)'),
  contentHash: z
    .string()
    .min(1)
    .describe(
      'Content hash of the written zip bundle — the INV-13 crash precheck compares it against the on-disk manifest to decide re-emit vs redo',
    ),
  eventCount: z
    .number()
    .int()
    .nonnegative()
    .describe('Number of events in the exported stream extract (recorded in metadata.json)'),
  missingArtifacts: z
    .array(z.string().min(1))
    .optional()
    .describe('Referenced artifact paths that did not exist on disk — tolerated, listed in the bundle metadata'),
  idempotencyKey: z
    .string()
    .min(1)
    .describe('Same key as the paired export.requested intent (INV-8)'),
});
/**
 * The registration state of an event that landed although its registration says that nothing emits
 * it. It mirrors `NonEmittingLifecycle` in `emission-verifier.ts`: the lifecycle axis without
 * `active`. A new member must go in both places.
 */
export const NonEmittingLifecycle = z.enum(['planned', 'retired']);
export type NonEmittingLifecycle = z.infer<typeof NonEmittingLifecycle>;

/** One event that landed while its own registration says nothing emits it. */
export const LifecycleViolationEntry = z.object({
  event: z.string().min(1).describe('The event name that landed'),
  lifecycle: NonEmittingLifecycle.describe('The registration state that says nothing emits it'),
});
export type LifecycleViolationEntry = z.infer<typeof LifecycleViolationEntry>;

/**
 * An operation finished with its emission contract broken on one of two axes. Either an
 * unconditionally declared event did not land, or an event landed that its registration says nothing
 * emits. The payload names the action, the broken contract, and the `operationId` of the run.
 *
 * Each axis field holds the full set, not the first miss. Each axis can be empty, but the refinement
 * rejects a report with no evidence on either axis.
 */
export const EmissionViolatedData = z
  .object({
    action: z
      .string()
      .min(1)
      .describe('The dispatched action whose handler completed without its declared emissions'),
    missingEvents: z
      .array(z.string().min(1))
      .describe(
        'Every unconditionally declared event name that did not land — the full set, not the first miss',
      ),
    lifecycleViolations: z
      .array(LifecycleViolationEntry)
      .optional()
      .describe(
        'Every landed event whose own registration says nothing emits it — the full set, not the first',
      ),
    operationId: z
      .string()
      .min(1)
      .describe('Identifier of the dispatch operation the verifier assessed, joining this finding to that run'),
  })
  .refine(
    (data) => data.missingEvents.length > 0 || (data.lifecycleViolations?.length ?? 0) > 0,
    {
      message: 'emission.violated requires evidence on at least one axis: missingEvents or lifecycleViolations',
    },
  );

/**
 * The closed set of cursor and tail disagreement directions. It mirrors
 * `ProjectionDegradationReason` in `projections/freshness.ts`, and a new member must go in both
 * places.
 */
export const ProjectionDegradedReason = z.enum([
  /** The fold stops short of the durable tail — the answer omits recent events. */
  'projection-behind',
  /** The fold claims events past the durable tail — fold and log contradict. */
  'projection-ahead',
]);
export type ProjectionDegradedReason = z.infer<typeof ProjectionDegradedReason>;

/**
 * The folds of a stream disagree with its durable event tail. The record is durable, so another
 * process, or this one after a restart, can tell "no tasks completed" from "the fold has not seen
 * the events". `streamId` is the assessed stream and the fold key. The event itself is on
 * `meta/projection-health`.
 */
export const ProjectionDegradedData = z.object({
  streamId: z
    .string()
    .min(1)
    .describe('The assessed stream — NOT the stream this event lives on (meta/projection-health)'),
  reason: ProjectionDegradedReason,
  eventTail: z
    .number()
    .int()
    .nonnegative()
    .describe('MAX(events.sequence) observed for the assessed stream at detection time'),
  projectionCursor: z
    .number()
    .int()
    .nonnegative()
    .describe('The trailing (worst) projection cursor observed for the assessed stream'),
  lag: z
    .number()
    .int()
    .describe('eventTail - projectionCursor; negative when a projection runs ahead of the log'),
  staleViews: z
    .array(z.string().min(1))
    .describe('Projections that disagree with the tail, worst first'),
});

/**
 * The paired resolution. It is published only when a stream with an unresolved
 * `projection.degraded` record caught the tail, so the folded health state can return to healthy.
 */
export const ProjectionRecoveredData = z.object({
  streamId: z
    .string()
    .min(1)
    .describe('The assessed stream whose folds have caught the durable tail'),
  eventTail: z.number().int().nonnegative(),
  projectionCursor: z.number().int().nonnegative(),
});

export const AdmissionProofEventVersionSchema = z.literal('1.0');

/** A durable evidence fact. The runtime evidence union owns the subject and the provenance. */
export const AdmissionEvidenceRecordedData = z
  .object({
    eventVersion: AdmissionProofEventVersionSchema,
    evidence: AdmissionEvidenceV1Schema,
    /**
     * The explicit append-only rerun link. Attribution comes from the producer snapshot of the
     * superseding evidence. Replay never rewrites the predecessor.
     */
    supersedesEvidenceId: EvidenceIdSchema.optional(),
  })
  .strict()
  .superRefine((record, ctx) => {
    if (record.supersedesEvidenceId === record.evidence.evidenceId) {
      ctx.addIssue({
        code: 'custom',
        path: ['supersedesEvidenceId'],
        message: 'evidence cannot supersede itself',
      });
    }
  })
  .readonly();

export type AdmissionEvidenceRecorded = z.infer<typeof AdmissionEvidenceRecordedData>;

export const IntentExecutedLeafEntry = z
  .object({
    action: z.string().min(1).describe('Registered action name the compiled leaf invoked'),
    status: z
      .enum(['passed', 'failed', 'advisory-failed'])
      .describe('Per-leaf outcome after the runbook onFail policy was applied'),
    sequences: z
      .array(z.number().int().positive())
      .describe('Event-store sequence numbers appended while executing this leaf'),
  })
  .strict();

/**
 * Caller-supplied steering, recorded for audit. No durable per-task `riskTier` or
 * `boundaryTouching` stamp exists, so `source` names where the values came from.
 */
export const IntentExecutedSteering = z
  .object({
    riskTier: z
      .enum(['low', 'medium', 'high'])
      .optional()
      .describe('Caller-supplied risk tier passed through to the intent args'),
    boundaryTouching: z
      .boolean()
      .optional()
      .describe('Caller-supplied boundary-touching flag passed through to the intent args'),
    source: z
      .enum(['caller-args', 'capsule'])
      .describe(
        'Provenance of the two fields above — caller-supplied, or read off the pinned capsule a ' +
          'settlement composed this segment under; never a resolved durable stamp',
      ),
  })
  .strict();

/**
 * The operation event that a bounded intent segment commits under the caller `operationId`. It is
 * appended on the committed path and on the failed path, so each `execute_intent` call leaves a fact.
 */
export const OrchestrateIntentExecutedData = z
  .object({
    operationId: z
      .string()
      .min(1)
      .describe('Caller-supplied (or core-minted) idempotency key for this execute_intent call'),
    intent: z.string().min(1).describe('Named intent id that was compiled and executed'),
    outcome: z
      .enum(['committed', 'failed'])
      .describe('Whether every leaf ran to completion or the segment halted on a blocking failure'),
    failedLeaf: z
      .string()
      .min(1)
      .optional()
      .describe('Action name of the leaf that halted the segment, present only when outcome is failed'),
    leaves: z
      .array(IntentExecutedLeafEntry)
      .describe('Compact per-leaf summary in execution order'),
    requestDigest: z
      .string()
      .min(1)
      .describe('Digest of {intent, streamId, validated args} — the replay fast-path comparison key'),
    steering: IntentExecutedSteering.optional().describe(
      'Caller-supplied riskTier/boundaryTouching, when either was passed to execute_intent',
    ),
    /**
     * Required, with at least one entry. The run-bundle integrity oracle reports a custodial settlement
     * without a reference as a violation, so the bytes must be in custody before this record exists.
     * The producer parse and the generic append tool validate this field, not the store, so older rows
     * stay readable. The key is the constant that the oracle reads.
     */
    [BUNDLE_REF_FIELD]: z
      .array(BundleRefV1Schema)
      .min(1)
      .describe(
        'Content-addressed run-bundle references (artifact id + sha256) for the receipt and ' +
          'per-leaf trace this record summarises; the bytes are durable before this row exists',
      ),
  })
  .strict();

/** How many findings of one kind this settlement reported. */
export const SettlementFindingCount = z
  .object({
    kind: z.string().min(1).describe('Adjudication finding kind, as `verbs/settle` names it'),
    count: z.number().int().positive().describe('How many findings of this kind the batch produced'),
  })
  .strict();

/**
 * What the adjudication looked at. A batch that adjudicated nothing and a clean batch both report
 * zero findings. Only this denominator tells them apart, so it travels with the record.
 */
export const SettlementCensusData = z
  .object({
    claims: z.number().int().nonnegative().describe('Claims submitted in this batch'),
    requiredResults: z
      .number()
      .int()
      .nonnegative()
      .describe("Tasks the capsule's settlement contract required a result from"),
    fields: z.number().int().nonnegative().describe('Declared result fields read against a claim'),
    evidence: z.number().int().nonnegative().describe('Evidence entries checked for admissibility'),
    deviations: z.number().int().nonnegative().describe('Deviations proposed against the envelope'),
    verification: z
      .number()
      .int()
      .nonnegative()
      .describe('Task verification outcomes read on the final pass; zero when no verification ran'),
    decisions: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe(
        'Decisions read against proposed deviations; absent on a record written before a held ' +
          'batch could be decided',
      ),
  })
  .strict();

/** One task that a settlement leaves unresolved, and the kind of the finding against it. */
export const SettlementUnresolvedCause = z
  .object({
    taskId: z.string().min(1).describe('The task that the correction claims'),
    cause: z.string().min(1).describe('Adjudication finding kind, as `verbs/settle` names it'),
  })
  .strict();

/** One delegated choice that an accepted task records. The statement of the choice is in the referenced bundle. */
export const SettlementRecordedRationale = z
  .object({
    taskId: z.string().min(1).describe('The accepted task whose claim records the choice'),
    delegatedDecision: z
      .string()
      .min(1)
      .describe("The id of the delegated decision in the capsule's authority that the choice is made under"),
  })
  .strict();

/**
 * The critic verdict on a settlement record: the critic step, the verdict and the integration tip that it judged.
 * It also holds the pass state of each review dimension that the critic claim names.
 */
export const SettlementCriticVerdict = z
  .object({
    stepId: z.string().min(1).describe('The critic stage step, whose review entry the fold sets'),
    verdict: z.enum(['APPROVED', 'NEEDS_FIXES', 'BLOCKED']).describe('The computeVerdict result of the critic claim'),
    tip: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/).describe('The integration tip that the critic reviewed'),
    dimensions: z.record(z.string(), z.boolean()).optional().describe('The pass state of each named review dimension'),
  })
  .strict();

/** The synthesis boundary on a settlement record: the integration ref, its tip and the digest of the suite evidence there. */
export const SettlementBoundaryReached = z
  .object({
    ref: z.string().min(1).describe('The full integration ref that contains every accepted task head'),
    tip: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/).describe('The integration tip where the suite passed'),
    suiteEvidenceDigest: z.string().regex(/^[a-f0-9]{64}$/).describe('The digest of the stored local suite observation'),
  })
  .strict();

/**
 * One non-batch stage that a compiler 10 settlement judged. The workflow-state fold sets the fact of the stage from it.
 * A single-agent stage sets `implementation.complete`, a verify stage sets `validation.testsPass`, and a document stage sets its pinned fact.
 */
export const SettlementJudgedStage = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('single-agent'),
    stepId: z.string().min(1).describe('The single-agent step'),
    taskId: z.string().min(1).describe('The accepted task of the stage'),
  }).strict(),
  z.object({
    kind: z.literal('verify'),
    stepId: z.string().min(1).describe('The verify step'),
    tip: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/).describe('The integration tip where the suite passed'),
    suiteEvidenceDigest: z.string().regex(/^[a-f0-9]{64}$/).describe('The digest of the stored local suite observation'),
  }).strict(),
  z.object({
    kind: z.literal('document'),
    stepId: z.string().min(1).describe('The document step'),
    fact: z.enum(['validation.docsUpdated', 'artifacts.sources', 'artifacts.report']).describe('The fact that the fold sets'),
    head: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/).describe('The commit whose tree holds each path'),
    paths: z.array(z.string().min(1)).min(1).describe('The produced paths'),
  }).strict(),
]);

/**
 * The record of one adjudicated batch. The payload is a summary: the capsule, the outcome, the
 * accepted tasks, the unresolved tasks, and the finding count of each kind. It also names the
 * delegated choices that the accepted tasks record. The findings and the claims are in the
 * referenced bundle, so no projection folds them. Counts keep the row size independent of the
 * number of findings.
 */
export const ExecutionSettledData = z
  .object({
    operationId: z
      .string()
      .min(1)
      .describe('Caller-supplied (or core-minted) idempotency key for this settle call'),
    workflowId: z.string().min(1).describe('Workflow the settled capsule compiled for'),
    capsuleVersion: z
      .number()
      .int()
      .min(1)
      .describe('Which compilation of the design was applied — half of the settlement key'),
    batchId: z.string().min(1).describe('The batch this settlement adjudicated — the other half'),
    definitionVersion: z
      .string()
      .min(1)
      .describe('Digest of the workflow definition the capsule compiled from'),
    outcome: z
      .enum(SETTLEMENT_OUTCOMES)
      .describe(
        'How the batch stands: settled, accepted-with-rationale, corrective-capsule, ' +
          'deviation-pending, rejected, or recompile-required',
      ),
    round: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        'Which settlement round of the batch this record closes: absent for the round that ' +
          'submitted it, 1 for the round that decided its held deviations',
      ),
    acceptedTasks: z
      .array(z.string().min(1))
      .describe('Task ids whose claims were adjudicated with no finding against them'),
    unresolvedTasks: z
      .array(SettlementUnresolvedCause)
      .min(1)
      .optional()
      .describe(
        'Under corrective-capsule, the tasks the correction claims, sorted by task id, each with ' +
          'the kind of its finding; absent under every other outcome and on a record written ' +
          'before settlement named them',
      ),
    rationales: z
      .array(SettlementRecordedRationale)
      .min(1)
      .optional()
      .describe(
        'The delegated choices that the accepted tasks record, sorted by task id and then by ' +
          'decision id; present only under an outcome that reached verification, and absent ' +
          'when no accepted claim carries a rationale and on a record written before a claim ' +
          'could carry one',
      ),
    findingCounts: z
      .array(SettlementFindingCount)
      .describe('Findings by kind; the findings themselves are in the referenced bundle'),
    critic: SettlementCriticVerdict.optional().describe(
      'The critic verdict of a compiler 9 batch at the observed integration tip; the workflow-state fold sets reviews.<stepId> from it',
    ),
    boundary: SettlementBoundaryReached.optional().describe(
      'The synthesis boundary that a compiler 9 batch reached; the workflow-state fold sets synthesis.boundaryReached from it',
    ),
    judgedStages: z.array(SettlementJudgedStage).min(1).optional().describe(
      'The single-agent, verify and document stages that a compiler 10 batch judged; the workflow-state fold sets the fact of each',
    ),
    adjudicated: SettlementCensusData.describe('The denominator this verdict was reached over'),
    executor: SettlementExecutorSchema.optional().describe(
      'The executor that the batch claims. Remit does not verify it, and it does not change the verdict',
    ),
    decisionRequired: z.literal(true).optional().describe(
      'Present when the settlement stayed at a blocked stage or an exhausted rework, so an operator must decide',
    ),
    requestDigest: z
      .string()
      .min(1)
      .describe('Digest of {capsule identity, batch, claims} — the replay comparison key'),
    /**
     * Required, with at least one entry, for the same reason as on the executor record. The
     * adjudication bundle is in custody before this record exists.
     */
    [BUNDLE_REF_FIELD]: z
      .array(BundleRefV1Schema)
      .min(1)
      .describe(
        'Content-addressed reference to the adjudication bundle this record summarises; ' +
          'the bytes are durable before this row exists',
      ),
  })
  .strict();
export type ExecutionSettled = z.infer<typeof ExecutionSettledData>;

export const WorkflowPreparedData = z
  .object({
    operationId: z
      .string()
      .min(1)
      .describe('The claim this compilation was recorded under, derived from its inputs'),
    workflowId: z.string().min(1).describe('Workflow the capsule compiled for'),
    workflowType: z.string().min(1).describe('The workflow type whose definition was lowered'),
    capsuleVersion: z
      .number()
      .int()
      .min(1)
      .describe('Which compilation this is — monotonic per workflow, and half of the settlement key'),
    definitionVersion: z
      .string()
      .min(1)
      .describe('Digest of the workflow definition the capsule compiled from'),
    designVersion: z
      .string()
      .min(1)
      .describe('The design version this compilation pinned: the revision counter of the stream'),
    capsuleDigest: z
      .string()
      .min(1)
      .describe(
        'Content address of the compiled capsule, as bare sha256 hex; settlement refuses a ' +
          'submitted capsule that does not match it',
      ),
    bootstrapRequestDigest: z.string().min(1).optional(),
    planRecordDigest: z.string().min(1).optional(),
    track: z.string().min(1).nullable().optional().describe('The track of the pinned stage path, or null for a path with no track'),
    detectedHarness: HarnessIdSchema.optional().describe('The harness that ran prepare, from its environment'),
    compilerVersion: z.string().min(1).describe('The compiler that produced the capsule'),
    taskCount: z.number().int().nonnegative().describe('Tasks in the compiled batch; a compiler 10 capsule whose first stage is a document stage has none'),
    requestDigest: z
      .string()
      .min(1)
      .describe('Digest of the compilation inputs — the replay comparison key'),
    /**
     * Required, with at least one entry. The capsule and its definition are in custody before this
     * record exists, and a record that names no bytes pins an unreadable capsule.
     */
    [BUNDLE_REF_FIELD]: z
      .array(BundleRefV1Schema)
      .min(1)
      .describe(
        'Content-addressed reference to the compiled capsule and its definition; ' +
          'the bytes are durable before this row exists',
      ),
  })
  .strict();
export type WorkflowPrepared = z.infer<typeof WorkflowPreparedData>;

/**
 * What every divergence fact says about its settlement. A decision is a fact about a held batch, not
 * a new batch. Both facts name the settlement and a content-derived deviation id, so a reader can
 * pair each decision with its proposal.
 */
const DeviationSettlementIdentity = {
  operationId: z.string().min(1).describe('The settle call this fact was recorded under'),
  workflowId: z.string().min(1).describe('Workflow the settled capsule compiled for'),
  capsuleVersion: z.number().int().min(1).describe('Which compilation the batch ran under'),
  batchId: z.string().min(1).describe('The held batch the deviation belongs to'),
  deviationId: z
    .string()
    .min(1)
    .describe('Content-derived id of the deviation, the same on the proposal and its decision'),
};

export const DeviationProposedData = z
  .object({
    ...DeviationSettlementIdentity,
    deviationKind: z.string().min(1).describe("A kind the capsule's deviation envelope admits"),
    statement: z
      .string()
      .min(1)
      .describe("What the worker found wrong with the capsule's assumption, in its words"),
    affectedTasks: z
      .array(z.string().min(1))
      .optional()
      .describe(
        'The unfinished tasks the deviation affects, sorted and unique; absent when it names ' +
          'none, and on a row written before a deviation could name tasks',
      ),
  })
  .strict();

export const DeviationDecidedData = z
  .object({
    ...DeviationSettlementIdentity,
    decision: z
      .enum(['accepted', 'rejected'])
      .describe('Whether the proposed deviation stands: accepted admits the work, rejected refuses the batch'),
    actor: z.string().min(1).describe('Who decided: a person, or a named policy'),
    rationale: z.string().min(1).describe('Why, as the decider put it'),
  })
  .strict();
export type DeviationDecided = z.infer<typeof DeviationDecidedData>;

/**
 * The record of one design revision. One decision round leaves at most one row, for all the
 * material deviations that the round accepted. The schema is structural: it does not compare the
 * two versions, and it does not check the order of the lists. The change itself is in the
 * referenced settlement bundle, which holds each deviation and its decision.
 */
export const DesignRevisedData = z
  .object({
    operationId: z.string().min(1).describe('The settle call that recorded the revision'),
    workflowId: z.string().min(1).describe('Workflow the settled capsule compiled for'),
    capsuleVersion: z.number().int().min(1).describe('Which compilation the decided batch ran under'),
    batchId: z.string().min(1).describe('The batch whose decision round accepted the deviations'),
    priorDesignVersion: z
      .number()
      .int()
      .min(1)
      .describe('The design version of the stream before this revision; 1 when no row came before'),
    nextDesignVersion: z
      .number()
      .int()
      .min(2)
      .describe('The design version of the stream from this row on'),
    deviationIds: z
      .array(z.string().min(1))
      .min(1)
      .describe('Ids of the accepted material deviations that this revision records, sorted'),
    affectedTasks: z
      .array(z.string().min(1))
      .describe('The unfinished tasks those deviations affect, as one sorted list; empty when they name none'),
    [BUNDLE_REF_FIELD]: z
      .array(BundleRefV1Schema)
      .min(1)
      .describe(
        'Content-addressed reference to the settlement bundle of the decision round; ' +
          'the bytes are durable before this row exists',
      ),
  })
  .strict();
export type DesignRevised = z.infer<typeof DesignRevisedData>;

/**
 * The record of one recompile. The first prepare after one or more design revisions leaves one
 * row, in the same commit as its prepared record. The declared tasks are the tasks that those
 * revisions name. The invalidated tasks are the unfinished tasks that the change reaches in the
 * plan, and a later prepare can compile some of them. The schema is structural: it does not
 * compare the versions, and it does not check the order of the lists.
 */
export const CapsuleRecompiledData = z
  .object({
    operationId: z.string().min(1).describe('The prepare call that recorded the recompile'),
    workflowId: z.string().min(1).describe('Workflow the capsule compiled for'),
    capsuleVersion: z
      .number()
      .int()
      .min(2)
      .describe('The capsule version that this prepare compiled, under the next design version'),
    capsuleDigest: z
      .string()
      .min(1)
      .describe('Content address of that capsule, as on the prepared record of the same commit'),
    priorCapsuleVersion: z
      .number()
      .int()
      .min(1)
      .describe('The capsule version of the latest prepared record before this one'),
    priorDesignVersion: z
      .number()
      .int()
      .min(1)
      .describe('The design version of the stream before the first revision that this row records'),
    nextDesignVersion: z
      .number()
      .int()
      .min(2)
      .describe('The design version of the stream after the last revision that this row records'),
    declaredTasks: z
      .array(z.string().min(1))
      .describe('The tasks that those revisions name, as one sorted list; empty when they name none'),
    invalidatedTasks: z
      .array(z.string().min(1))
      .describe(
        'The unfinished tasks that the change reaches: each unfinished declared task, and each ' +
          'unfinished task that waits on an invalidated task; in plan order',
      ),
    [BUNDLE_REF_FIELD]: z
      .array(BundleRefV1Schema)
      .min(1)
      .describe(
        'Content-addressed reference to the prepared bundle of the recompiled capsule; ' +
          'the bytes are durable before this row exists',
      ),
  })
  .strict();
export type CapsuleRecompiled = z.infer<typeof CapsuleRecompiledData>;

export const EVENT_DATA_SCHEMAS: Partial<Record<EventType, z.ZodSchema>> = {
  'workflow.started': WorkflowStartedData,
  'workflow.transition': WorkflowTransitionData,
  'workflow.fix-cycle': WorkflowFixCycleData,

  'task.assigned': TaskAssignedData,
  'task.completed': TaskCompletedData,
  'task.failed': TaskFailedData,

  'gate.executed': GateExecutedData,

  'eval.run.started': EvalRunStartedData,
  'eval.case.completed': EvalCaseCompletedData,
  'eval.run.completed': EvalRunCompletedData,
  'eval.judge.calibrated': JudgeCalibratedDataSchema,

  'diagnostic.executed': DiagnosticExecutedDataSchema,

  'onboard.requested': OnboardRequestedDataSchema,
  'onboard.executed': OnboardExecutedDataSchema,

  'feedback.recorded': FeedbackRecordedData,

  'command.resolved': CommandResolvedEventSchema,
  'phase.entered': PhaseEnteredData,
  'phase.exited': PhaseExitedData,

  'workspace.resolved': WorkspaceResolvedData,

  'elicitation.requested': ElicitationRequestedData,
  'elicitation.fulfilled': ElicitationFulfilledData,
  'elicitation.declined': ElicitationDeclinedData,

  'export.requested': ExportRequestedData,
  'export.executed': ExportExecutedData,

  'emission.violated': EmissionViolatedData,

  'projection.degraded': ProjectionDegradedData,
  'projection.recovered': ProjectionRecoveredData,
  'admission.evidence-recorded': AdmissionEvidenceRecordedData,

  'orchestrate.intent_executed': OrchestrateIntentExecutedData,
  'execution.settled': ExecutionSettledData,
  'workflow.prepared': WorkflowPreparedData,
  'deviation.proposed': DeviationProposedData,
  'deviation.decided': DeviationDecidedData,
  'design.revised': DesignRevisedData,
  'capsule.recompiled': CapsuleRecompiledData,
};

export type WorkflowEvent = z.infer<typeof WorkflowEventBase>;
export type OnboardRequested = z.infer<typeof OnboardRequestedDataSchema>;
export type OnboardExecuted = z.infer<typeof OnboardExecutedDataSchema>;
export type ProjectionDegraded = z.infer<typeof ProjectionDegradedData>;
export type ProjectionRecovered = z.infer<typeof ProjectionRecoveredData>;

export interface EventCatalog {
  types: Record<string, {
    source: string;
    isBuiltIn: boolean;
    hasSchema: boolean;
  }>;
  bySource: {
    auto: string[];
    model: string[];
    hook: string[];
    planned: string[];
    /** Retired types: the schema stays for replay, and nothing emits them. */
    retired: string[];
  };
  totalCount: number;
}

/**
 * Returns a catalog of all registered event types, built-in and custom. Each entry has the emission
 * source, the built-in status, and whether the type has a data schema. It has no side effects.
 */
export function serializeEventCatalog(): EventCatalog {
  const allTypes = getValidEventTypes();
  const registry = EVENT_EMISSION_REGISTRY as Record<string, EventEmissionSource>;
  const schemas = EVENT_DATA_SCHEMAS as Partial<Record<string, z.ZodSchema>>;

  const types: EventCatalog['types'] = {};
  const bySource: EventCatalog['bySource'] = {
    auto: [],
    model: [],
    hook: [],
    planned: [],
    retired: [],
  };

  for (const eventType of allTypes) {
    const source = registry[eventType] ?? 'model';
    const isBuiltIn = isBuiltInEventType(eventType);
    const hasSchema = eventType in schemas && schemas[eventType] !== undefined;

    types[eventType] = { source, isBuiltIn, hasSchema };
    bySource[source as keyof EventCatalog['bySource']].push(eventType);
  }

  return {
    types,
    bySource,
    totalCount: allTypes.length,
  };
}
