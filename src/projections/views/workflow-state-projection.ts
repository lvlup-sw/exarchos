/** Folds stored event rows into workflow state. */

import { recordedInitialPhaseOf } from '../../events/event-validation.js';

import type { ViewProjection } from './materializer.js';
import type {
  AdmissionEvidenceRecorded,
  WorkflowEvent,
  EventType,
} from '../../events/schemas.js';
import { isBuiltInEventType } from '../../events/schemas.js';
import { isBuiltInWorkflowType, type BuiltInWorkflowType } from '../../workflow/stages/template.js';
import {
  selectEvidence,
  type EvidenceContradiction,
  type EvidenceSelectionDiagnostic,
  type EvidenceSupersession,
} from '../../workflow/admission/select-evidence.js';
import { isPlainObject, applyDotPath, StateStoreError } from '../../workflow/state-mutation.js';
import { ErrorCode, readStoredPhase } from '../../workflow/schemas.js';
import type { DesignDepth } from '../../workflow/plan-depth-policy.js';

export const WORKFLOW_STATE_VIEW = 'workflow-state';

/** Default phases for old start rows that carried no initial phase. */
const ORIGINAL_START_PHASES: Readonly<Record<BuiltInWorkflowType, string>> = {
  feature: 'plan',
  debug: 'triage',
  refactor: 'explore',
  oneshot: 'plan',
  discovery: 'gathering',
};

export interface WorkflowStateView {
  version: string;
  featureId: string;
  workflowType: string;
  phase: string;
  /** Active phase-entry identity, sourced only from persisted lifecycle data. */
  phaseAttemptId?: string;
  /**
   * The timestamp of the first `workflow.started` fold. A re-fold keeps a stamped value,
   * so the fold stays idempotent. The `''` from `init()` counts as unset.
   */
  createdAt: string;
  updatedAt: string;
  artifacts: { design: string | null; plan: string | null; pr: string | string[] | null };
  tasks: TaskEntry[];
  worktrees: Record<string, unknown>;
  /**
   * Review entries. `review.routed` stores its data under the PR number. The
   * `mutation-adequacy` gate result becomes `reviews['mutation-adequacy']` with status
   * `pass`, so `allReviewsPassed` finds the dimension. The `passed`, `mutationScore`,
   * `noCoverage`, `skipped`, and `degraded` fields come from the gate result. A
   * `degraded` run has no score, and `allReviewsPassed` fails it under block enforcement.
   */
  reviews: Record<string, unknown>;
  integration: { passed: boolean } | null;
  synthesis: {
    integrationBranch: string | null;
    mergeOrder: string[];
    mergedBranches: string[];
    prUrl: string | string[] | null;
    prFeedback: unknown[];
    /** Set only by the boundary field of a settlement record. The initial view does not hold it. */
    boundaryReached?: true;
  };
  /** The state schema carries this field. The event store owns the durable history. */
  _events: Array<{type: string; timestamp: string; data?: unknown}>;
  _version: number;
  /** Tasks that still back the settlement-derived implementation fact. */
  _settledImplementationTasks?: readonly string[];
  _history: Record<string, string>;
  _checkpoint: CheckpointEntry;
  /**
   * The resolved verification obligation from `phase.entered`. `phase.exited` records
   * the gate status. The value is `null` until the first `phase.entered`.
   */
  phaseObligation: PhaseObligationEntry | null;
  /**
   * Proof data for audit and shadow use only. The histories are append-only event data.
   * The derived arrays are a deterministic selection, and they do not change the phase.
   */
  admissionProof: AdmissionProofView;
  /**
   * The frozen planning depth of the feature, the feature-level analog of the task
   * `riskTier`. The PLAN `phase.entered` event freezes it, and the plan-structure gate
   * resolver reads it. A `phase.entered` event without the field does not clear it.
   * It is absent until the first PLAN `phase.entered`, and readers then use `'standard'`.
   */
  designDepth?: DesignDepth;
  [key: string]: unknown;
}

interface PhaseObligationEntry {
  phase: string;
  kind: string;
  resolver: string | null;
  resolvedGates: Array<{ family: string; gate: string }>;
  policySource: string;
  mode: string;
  /** The frozen POLA posture (trust tier) for the phase kind. */
  posture: string;
  /**
   * The risk tier at which the obligation was resolved, frozen with it. Later
   * resolutions read it as the authority. It is absent on old logs, and the fold does
   * not invent a default, because an invented value is the defect.
   */
  riskTier?: string;
  boundaryTouching?: boolean;
  enteredAt: string;
  exited: boolean;
  allRequiredGatesPassed: boolean | null;
}

interface TaskEntry {
  id: string;
  title: string;
  status: string;
  branch?: string | undefined;
  worktreePath?: string | undefined;
  completedAt?: string;
  [key: string]: unknown;
}

interface CheckpointEntry {
  timestamp: string;
  phase: string;
  summary: string;
  operationsSince: number;
  fixCycleCount: number;
  lastActivityTimestamp: string;
  staleAfterMinutes: number;
}

export interface AdmissionProofView {
  evidenceHistory: readonly AdmissionEvidenceRecorded[];
  activeEvidence: readonly AdmissionEvidenceRecorded[];
  supersessions: readonly EvidenceSupersession[];
  contradictions: readonly EvidenceContradiction[];
  diagnostics: readonly EvidenceSelectionDiagnostic[];
}

function emptyAdmissionProof(): AdmissionProofView {
  return {
    evidenceHistory: [],
    activeEvidence: [],
    supersessions: [],
    contradictions: [],
    diagnostics: [],
  };
}

/** Immutably update a task by ID. Returns the original view if taskId not found. */
function updateTask(
  view: WorkflowStateView,
  taskId: string,
  updater: (task: TaskEntry) => TaskEntry,
): WorkflowStateView {
  const idx = view.tasks.findIndex((t) => t.id === taskId);
  if (idx < 0) return view;

  const updatedTasks = [...view.tasks];
  const existing = updatedTasks[idx];
  if (existing === undefined) return view;
  updatedTasks[idx] = updater(existing);
  return { ...view, tasks: updatedTasks };
}

/**
 * The view after a patch, with the boundary fact of the view before it. Only a settlement record sets `synthesis.boundaryReached`.
 * Thus a patch can neither write the fact nor remove it.
 */
function keepSettledBoundary(before: WorkflowStateView, after: WorkflowStateView): WorkflowStateView {
  const prior: unknown = before.synthesis;
  const reached = isPlainObject(prior) && prior.boundaryReached === true;
  const raw: unknown = after.synthesis;
  if (!isPlainObject(raw)) return { ...after, synthesis: before.synthesis };
  if (reached === (raw.boundaryReached === true) && (reached || !Object.hasOwn(raw, 'boundaryReached'))) return after;
  const { boundaryReached: _patched, ...rest } = after.synthesis;
  return { ...after, synthesis: { ...rest, ...(reached ? { boundaryReached: true as const } : {}) } };
}

/** The view with one field of a top-level record set. A missing or non-record top-level value becomes an empty record first. */
function withFact(view: WorkflowStateView, key: string, field: string, value: unknown): WorkflowStateView {
  const current: unknown = view[key];
  const child = isPlainObject(current) ? current : {};
  return { ...view, [key]: { ...child, [field]: value } };
}

/**
 * Folds the judged stages of one compiler 10 settlement record. A single-agent stage sets `implementation.complete`, and a verify stage
 * sets `validation.testsPass`. A document stage sets its fact: `validation.docsUpdated` becomes true, `artifacts.sources` holds the paths,
 * and `artifacts.report` holds the first path. An entry of another shape changes nothing.
 */
function foldJudgedStages(view: WorkflowStateView, judged: readonly Record<string, unknown>[]): WorkflowStateView {
  let next = view;
  for (const stage of judged) {
    if (stage.kind === 'single-agent' && typeof stage.taskId === 'string') {
      const tasks = new Set(next._settledImplementationTasks);
      tasks.add(stage.taskId);
      next = withFact({ ...next, _settledImplementationTasks: [...tasks] }, 'implementation', 'complete', true);
    }
    if (stage.kind === 'verify') next = withFact(next, 'validation', 'testsPass', true);
    if (stage.kind !== 'document' || !Array.isArray(stage.paths)) continue;
    const paths = stage.paths.filter((path): path is string => typeof path === 'string');
    if (stage.fact === 'validation.docsUpdated') next = withFact(next, 'validation', 'docsUpdated', true);
    if (stage.fact === 'artifacts.sources') next = withFact(next, 'artifacts', 'sources', paths);
    if (stage.fact === 'artifacts.report' && paths[0] !== undefined) next = withFact(next, 'artifacts', 'report', paths[0]);
  }
  return next;
}

/**
 * Folds the critic and boundary fields of one settlement record. The critic sets `reviews.<stepId>` to passed on APPROVED and to failed otherwise.
 * Each new critic record replaces the review entries that settle owns. Other review entries stay.
 * Each settlement replaces the boundary fact with the result for that batch.
 * The judged stages of a compiler 10 record fold first.
 */
function foldSettledStages(view: WorkflowStateView, data: unknown): WorkflowStateView {
  if (!isPlainObject(data)) return view;
  const critic = isPlainObject(data.critic) ? data.critic : undefined;
  const boundary = isPlainObject(data.boundary) ? data.boundary : undefined;
  const judged = Array.isArray(data.judgedStages) ? data.judgedStages.filter(isPlainObject) : [];
  let next = foldJudgedStages(view, judged);
  if (critic !== undefined && typeof critic.stepId === 'string' && typeof critic.verdict === 'string') {
    const status = critic.verdict === 'APPROVED' ? 'passed' : 'failed';
    const dimensions = isPlainObject(critic.dimensions) ? critic.dimensions : {};
    const entries: Record<string, unknown> = {};
    for (const [name, passed] of Object.entries(dimensions)) {
      if (typeof passed === 'boolean' && name !== critic.stepId) entries[name] = { status: passed ? 'passed' : 'failed', source: 'settle' };
    }
    entries[critic.stepId] = { status, verdict: critic.verdict, ...(typeof critic.tip === 'string' ? { tip: critic.tip } : {}), source: 'settle' };
    const otherReviews = Object.fromEntries(
      Object.entries(next.reviews).filter(([, entry]) => !isPlainObject(entry) || entry.source !== 'settle'),
    );
    next = { ...next, reviews: { ...otherReviews, ...entries } };
  }
  if (boundary !== undefined) {
    next = { ...next, synthesis: { ...next.synthesis, boundaryReached: true } };
  } else if (Object.hasOwn(next.synthesis, 'boundaryReached')) {
    const { boundaryReached: _stale, ...rest } = next.synthesis;
    next = { ...next, synthesis: rest };
  }
  return next;
}

/**
 * The projection of the `workflow-state` view. A recorded starting phase takes
 * precedence over the default phase for the workflow type.
 */
export const workflowStateProjection: ViewProjection<WorkflowStateView> = {
  init: (): WorkflowStateView => ({
    version: '1.1',
    featureId: '',
    workflowType: 'feature',
    phase: 'plan',
    createdAt: '',
    updatedAt: '',
    artifacts: { design: null, plan: null, pr: null },
    tasks: [],
    worktrees: {},
    reviews: {},
    integration: null,
    synthesis: {
      integrationBranch: null,
      mergeOrder: [],
      mergedBranches: [],
      prUrl: null,
      prFeedback: [],
    },
    _events: [],
    _version: 1,
    _history: {},
    _checkpoint: {
      timestamp: '',
      phase: '',
      summary: '',
      operationsSince: 0,
      fixCycleCount: 0,
      lastActivityTimestamp: '',
      staleAfterMinutes: 120,
    },
    phaseObligation: null,
    admissionProof: emptyAdmissionProof(),
  }),

  /**
   * Folds one event. A custom event type returns the view unchanged. A built-in type
   * narrows to `EventType`, so the `never` default makes a missing case a compile error.
   * Each built-in type that does not change the state has its own no-op case.
   *
   * `state.patched` applies each dot-path key to a clone with `applyDotPath`, as the file
   * write does, so an array-index path keeps the other elements. An empty patch returns
   * the same reference, because `reconcileFromEvents` counts a new reference as a change.
   * A reserved-field path is skipped on replay, and each other error throws.
   */
  apply: (view: WorkflowStateView, event: WorkflowEvent): WorkflowStateView => {
    if (!isBuiltInEventType(event.type)) return view;
    const type: EventType = event.type as EventType;
    switch (type) {
      case 'workflow.started': {
        const recordedPhase = recordedInitialPhaseOf(event);
        const data = event.data as {
          featureId?: string;
          workflowType?: string;
          synthesisPolicy?: 'always' | 'never' | 'on-request';
          phaseAttemptId?: string;
        } | undefined;
        if (!data) return view;

        const workflowType = data.workflowType ?? view.workflowType;
        const phase = recordedPhase ?? (isBuiltInWorkflowType(workflowType)
          ? ORIGINAL_START_PHASES[workflowType]
          : view.phase);

        const nextOneshot =
          workflowType === 'oneshot' && data.synthesisPolicy !== undefined
            ? {
                ...((view as unknown as Record<string, unknown>).oneshot as
                  | Record<string, unknown>
                  | undefined),
                synthesisPolicy: data.synthesisPolicy,
              }
            : undefined;

        return {
          ...view,
          featureId: data.featureId ?? view.featureId,
          workflowType,
          phase,
          ...(data.phaseAttemptId !== undefined
            ? { phaseAttemptId: data.phaseAttemptId }
            : {}),
          createdAt: view.createdAt || event.timestamp,
          updatedAt: event.timestamp,
          ...(nextOneshot !== undefined ? { oneshot: nextOneshot } : {}),
        };
      }

      case 'workflow.transition': {
        const data = event.data as {
          to?: string;
          historyUpdates?: Record<string, string>;
          phaseAttemptId?: string;
        } | undefined;
        if (!data?.to) return view;

        const newHistory = data.historyUpdates
          ? { ...view._history, ...data.historyUpdates }
          : view._history;

        return {
          ...view,
          phase: readStoredPhase(view.workflowType, data.to),
          ...(data.phaseAttemptId !== undefined
            ? { phaseAttemptId: data.phaseAttemptId }
            : {}),
          updatedAt: event.timestamp,
          _history: newHistory,
        };
      }

      case 'phase.entered': {
        const data = event.data as {
          phase?: string;
          kind?: string;
          resolver?: string | null;
          resolvedGates?: Array<{ family: string; gate: string }>;
          policySource?: string;
          mode?: string;
          posture?: string;
          designDepth?: DesignDepth;
          riskTier?: string;
          boundaryTouching?: boolean;
        } | undefined;
        if (!data?.phase || !data.kind) return view;

        return {
          ...view,
          updatedAt: event.timestamp,
          ...(data.designDepth ? { designDepth: data.designDepth } : {}),
          phaseObligation: {
            phase: data.phase,
            kind: data.kind,
            resolver: data.resolver ?? null,
            resolvedGates: data.resolvedGates ?? [],
            policySource: data.policySource ?? 'builtin',
            mode: data.mode ?? 'enforce',
            posture: data.posture ?? 'read-only',
            ...(data.riskTier !== undefined ? { riskTier: data.riskTier } : {}),
            ...(typeof data.boundaryTouching === 'boolean'
              ? { boundaryTouching: data.boundaryTouching }
              : {}),
            enteredAt: event.timestamp,
            exited: false,
            allRequiredGatesPassed: null,
          },
        };
      }

      case 'phase.exited': {
        const data = event.data as {
          phase?: string;
          allRequiredGatesPassed?: boolean;
        } | undefined;
        if (!data?.phase || view.phaseObligation === null) return view;

        return {
          ...view,
          updatedAt: event.timestamp,
          phaseObligation: {
            ...view.phaseObligation,
            exited: true,
            allRequiredGatesPassed: data.allRequiredGatesPassed ?? null,
          },
        };
      }

      case 'task.assigned': {
        const data = event.data as {
          taskId?: string;
          title?: string;
          branch?: string;
          worktree?: string;
        } | undefined;
        if (!data?.taskId) return view;

        const newTask: TaskEntry = {
          id: data.taskId,
          title: data.title ?? '',
          status: 'pending',
          branch: data.branch,
          worktreePath: data.worktree,
        };

        const existingIndex = view.tasks.findIndex((t) => t.id === data.taskId);
        if (existingIndex >= 0) {
          const updatedTasks = [...view.tasks];
          updatedTasks[existingIndex] = { ...updatedTasks[existingIndex], ...newTask };
          return { ...view, tasks: updatedTasks };
        }

        return { ...view, tasks: [...view.tasks, newTask] };
      }

      case 'task.completed': {
        const data = event.data as { taskId?: string } | undefined;
        if (!data?.taskId) return view;
        return updateTask(view, data.taskId, (t) => ({
          ...t,
          status: 'complete',
          completedAt: event.timestamp,
        }));
      }

      case 'task.failed': {
        const data = event.data as { taskId?: string } | undefined;
        if (!data?.taskId) return view;
        const updated = updateTask(view, data.taskId, (t) => ({ ...t, status: 'failed' }));
        const tasks = view._settledImplementationTasks;
        if (tasks === undefined || !tasks.includes(data.taskId)) return updated;
        const remaining = tasks.filter((taskId) => taskId !== data.taskId);
        return withFact({ ...updated, _settledImplementationTasks: remaining }, 'implementation', 'complete', remaining.length > 0);
      }

      case 'gate.executed': {
        const data = event.data as
          | {
              gateName?: string;
              layer?: string;
              passed?: boolean;
              details?: Record<string, unknown>;
            }
          | undefined;
        if (data?.gateName !== 'mutation-adequacy') return view;
        const details = isPlainObject(data.details)
          ? (data.details as Record<string, unknown>)
          : {};
        const rawScore = details.mutationScore;
        const rawNoCoverage = details.noCoverage;
        return {
          ...view,
          reviews: {
            ...view.reviews,
            'mutation-adequacy': {
              status: 'pass',
              gateName: 'mutation-adequacy',
              passed: data.passed === true,
              ...(typeof rawScore === 'number' ? { mutationScore: rawScore } : {}),
              ...(typeof rawNoCoverage === 'number' ? { noCoverage: rawNoCoverage } : {}),
              ...(details.skipped === true ? { skipped: true } : {}),
              ...(details.degraded === true ? { degraded: true } : {}),
            },
          },
        };
      }

      case 'execution.settled':
        return foldSettledStages(view, event.data);

      case 'state.patched': {
        const data = event.data as { patch?: unknown } | undefined;
        if (!data?.patch || !isPlainObject(data.patch) || Object.keys(data.patch).length === 0) {
          return view;
        }

        const next = structuredClone(view) as unknown as Record<string, unknown>;
        for (const [dotPath, value] of Object.entries(data.patch as Record<string, unknown>)) {
          try {
            applyDotPath(next, dotPath, value);
          } catch (err) {
            if (err instanceof StateStoreError && err.code === ErrorCode.RESERVED_FIELD) {
              continue;
            }
            throw err;
          }
        }

        return keepSettledBoundary(view, next as unknown as WorkflowStateView);
      }
      case 'workflow.fix-cycle':
      case 'eval.run.started':
      case 'eval.case.completed':
      case 'eval.run.completed':
      case 'eval.judge.calibrated':
      case 'diagnostic.executed':
      case 'onboard.requested':
      case 'onboard.executed':
      case 'command.resolved':
      case 'workspace.resolved':
      case 'elicitation.requested':
      case 'elicitation.fulfilled':
      case 'elicitation.declined':
      case 'export.requested':
      case 'export.executed':
        return view;

      case 'admission.evidence-recorded': {
        const evidenceHistory = [
          ...(view.admissionProof?.evidenceHistory ?? []),
          event.data as AdmissionEvidenceRecorded,
        ];
        const selection = selectEvidence({ evidence: evidenceHistory });
        return { ...view, admissionProof: { evidenceHistory, ...selection } };
      }
      case 'feedback.recorded':
      case 'projection.degraded':
      case 'projection.recovered':
      case 'emission.violated':
      case 'orchestrate.intent_executed':
      case 'workflow.prepared':
      case 'deviation.proposed':
      case 'deviation.decided':
      case 'design.revised':
      case 'capsule.recompiled':
        return view;

      default: {
        const _exhaustive: never = type;
        throw new Error(`Unhandled workflow event type: ${JSON.stringify(_exhaustive)}`);
      }
    }
  },

  /**
   * Reads a cached view as the current fold reads it. A view that an older fold cached can hold a retired feature phase.
   * The phase reads as its replacement phase, as a folded transition reads. A view with a current phase returns unchanged.
   */
  fromSnapshot: (view: WorkflowStateView): WorkflowStateView => {
    const phase = readStoredPhase(view.workflowType, view.phase);
    return phase === view.phase ? view : { ...view, phase };
  },
};
