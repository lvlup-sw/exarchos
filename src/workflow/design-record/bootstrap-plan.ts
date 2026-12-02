/**
 * Plans the start of an empty workflow at the first stage of its stage path.
 * The workflow block of the plan selects the path. The plan-depth checks run before the entry row.
 */

import { buildValidatedEvent } from '../../events/event-factory.js';
import { recordedInitialPhaseOf } from '../../events/event-validation.js';
import { PhaseEnteredData, WorkflowEventBase, type WorkflowEvent } from '../../events/schemas.js';
import { foldGuardInput } from '../../projections/guard-input/fold.js';
import { dangerBoundaryTouching, resolveDangerCoordinate } from '../admission/requirement-context.js';
import { PhaseAttemptIdSchema } from '../admission/types.js';
import { KIND_OBLIGATIONS, resolveGateSet, type PhaseKind } from '../phase-kind.js';
import { resolvePlanDepthPolicy, type DesignDepth, type PlanDepthGateName } from '../plan-depth-policy.js';
import { phaseKindOfStage, stagePathFor, type StagePath } from '../stages/template.js';
import type { VerificationProfile } from '../verification/profile.js';
import {
  evaluatePlanCoverage,
  evaluatePlanDecomposition,
  evaluatePlanExploration,
  evaluatePlanProvenance,
  evaluatePlanTestPaths,
  evaluatePlanTraceability,
} from './plan-checks.js';
import type { DesignRecordSnapshot } from './schema.js';
import { validateDesignRecord, type PlanFinding } from './validate.js';
import { workflowBlockRefusal, workflowPlanFactsOf, type RefactorTerms } from './workflow-facts.js';

export interface BootstrapPlanInput {
  readonly workflowType: string;
  readonly snapshot: DesignRecordSnapshot;
  readonly approvedDigest: string;
  readonly designDepth: DesignDepth;
  readonly profile: VerificationProfile;
  readonly skipPhases: readonly string[];
  /** Start and compatibility patch from the validated intent, with provisional envelope values for the fold. */
  readonly seed: readonly [start: WorkflowEvent, patch: WorkflowEvent];
  /** The refactor terms of the intent. They supply the track and the scope assessment before the workflow block of the plan. */
  readonly refactor?: RefactorTerms;
}

interface SourceDischarge {
  readonly phase: string;
  readonly phaseAttemptId: string;
  readonly gates: readonly PlanDepthGateName[];
}

type RefusalCode = 'BOOTSTRAP_UNSUPPORTED' | 'PHASE_NOT_PREPARABLE' | 'PLAN_UNSOUND' | 'DESIGN_APPROVAL_MISMATCH';

interface BootstrapRefusal {
  readonly ok: false;
  readonly code: RefusalCode;
  readonly message: string;
  readonly source?: Omit<SourceDischarge, 'gates'>;
  readonly gate?: string;
  readonly findings?: readonly PlanFinding[];
}

export type BootstrapPlanResult = BootstrapRefusal | {
  readonly ok: true;
  /** Complete planned rows with provisional sequence and timestamp values. */
  readonly rows: readonly WorkflowEvent[];
  readonly phase: string;
  readonly phaseAttemptId: string;
  readonly discharges: readonly SourceDischarge[];
  readonly effects: readonly 'log'[];
};

class BootstrapRefused extends Error {
  constructor(readonly refusal: BootstrapRefusal) {
    super(refusal.message);
  }
}

/** A refusal carries diagnostics and discards the local row buffer. */
function refuse(code: RefusalCode, message: string, detail?: Omit<BootstrapRefusal, 'ok' | 'code' | 'message'>): never {
  throw new BootstrapRefused({ ok: false, code, message, ...detail });
}

interface GateResult {
  readonly passed: boolean;
  readonly reason?: string;
  readonly findings?: readonly PlanFinding[];
}

/** Each evaluator runs on the immutable design capture and resolved profile. */
const CHECKS: Readonly<Record<PlanDepthGateName, (input: BootstrapPlanInput) => GateResult>> = {
  check_task_decomposition: ({ snapshot }) => evaluatePlanDecomposition(snapshot),
  check_plan_coverage: ({ snapshot }) => evaluatePlanCoverage(snapshot),
  spec_coverage_check: ({ snapshot, profile }) => evaluatePlanTestPaths(snapshot, profile),
  check_provenance_chain: ({ snapshot }) => evaluatePlanProvenance(snapshot),
  generate_traceability: ({ snapshot }) => evaluatePlanTraceability(snapshot),
  check_exploration_depth: ({ snapshot }) => evaluatePlanExploration(snapshot),
};

/** Use the same error text for evaluator and row validation faults. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The selected path, after the approval and the seed checks. */
function selectedPath(input: BootstrapPlanInput): StagePath {
  const { snapshot, approvedDigest, seed: [start, patch], workflowType } = input;
  if (approvedDigest !== snapshot.digest) {
    refuse('DESIGN_APPROVAL_MISMATCH', 'Bootstrap approval must name the captured design digest.');
  }
  const validation = validateDesignRecord(snapshot);
  if (!validation.passed) refuse('PLAN_UNSOUND', 'The typed plan is unsound.', { findings: validation.findings });
  if (typeof start.timestamp !== 'string' || typeof patch.timestamp !== 'string') {
    refuse('BOOTSTRAP_UNSUPPORTED', 'Bootstrap fold rows require provisional timestamps.');
  }
  WorkflowEventBase.parse(start);
  WorkflowEventBase.parse(patch);
  const stateForPath = foldGuardInput([start, patch]);
  const facts = workflowPlanFactsOf(workflowType, snapshot.workflow, input.refactor);
  const foldedTrack = typeof stateForPath.track === 'string' && stateForPath.track.length > 0 ? stateForPath.track : facts.track;
  const selected = stagePathFor(workflowType, {
    ...facts,
    ...(foldedTrack === undefined ? {} : { track: foldedTrack }),
  });
  const initialPhase = recordedInitialPhaseOf(start);
  const attempt = PhaseAttemptIdSchema.safeParse(start.data?.phaseAttemptId);
  if (selected === undefined || initialPhase !== selected.entryStepId
      || start.data?.workflowType !== workflowType || start.data.featureId !== start.streamId
      || typeof start.data.repoRoot !== 'string' || start.data.repoRoot.trim().length === 0 || !attempt.success
      || start.sequence !== 1 || patch.sequence !== 2 || patch.streamId !== start.streamId || patch.type !== 'state.patched') {
    refuse('BOOTSTRAP_UNSUPPORTED', 'Bootstrap requires a coherent versioned start at the first stage.');
  }
  const state = stateForPath;
  const artifacts = state.artifacts as { design?: unknown; plan?: unknown } | undefined;
  const review = state.planReview as { approved?: unknown } | undefined;
  if (artifacts?.design !== snapshot.reference || artifacts.plan !== snapshot.reference || review?.approved !== true) {
    refuse('DESIGN_APPROVAL_MISMATCH', 'Bootstrap compatibility facts must name the approved design record.');
  }
  const blockRefusal = workflowBlockRefusal(workflowType, snapshot.workflow, state.track, input.refactor);
  if (blockRefusal !== undefined) refuse('BOOTSTRAP_UNSUPPORTED', blockRefusal);
  const requiredFields = workflowType === 'debug'
    ? selected.key.track === 'thorough' ? ['symptom', 'rcaPath', 'fixDesignPath'] as const : ['symptom'] as const
    : [];
  for (const field of requiredFields) {
    if (!snapshot.workflow?.[field]?.trim()) {
      refuse('BOOTSTRAP_UNSUPPORTED', `The approved plan requires workflow.${field}.`);
    }
  }
  const scopeAssessment = (state.explore as { scopeAssessment?: unknown } | undefined)?.scopeAssessment;
  if (workflowType === 'refactor' && (typeof scopeAssessment !== 'string' || !scopeAssessment.trim())) {
    refuse('BOOTSTRAP_UNSUPPORTED', 'The approved plan requires workflow.scopeAssessment.');
  }
  for (const skip of input.skipPhases) {
    if (selected.stages.some((stage) => stage.stepId === skip)) {
      refuse('BOOTSTRAP_UNSUPPORTED', `Skip '${skip}' removes a phase in the required bootstrap prefix.`);
    }
  }
  return selected;
}

/** Each plan-depth check must pass before the entry row. */
function dischargePlan(input: BootstrapPlanInput, path: StagePath, phaseAttemptId: string): SourceDischarge {
  const source = { phase: path.entryStepId, phaseAttemptId };
  const gates = resolvePlanDepthPolicy(input.designDepth).sequence;
  for (const gate of gates) {
    let result: GateResult;
    try {
      result = CHECKS[gate](input);
    } catch (error) {
      refuse('PLAN_UNSOUND', `Frozen gate '${gate}' failed for '${path.entryStepId}': ${messageOf(error)}`, { source, gate });
    }
    if (result.passed !== true) {
      const reason = result.reason ?? 'The required check did not pass.';
      refuse('PLAN_UNSOUND', `Frozen gate '${gate}' failed for '${path.entryStepId}': ${reason}`, {
        source, gate, ...(result.findings === undefined ? {} : { findings: result.findings }),
      });
    }
  }
  return { ...source, gates };
}

/** The phase.entered row of the first stage. */
function entryRow(input: BootstrapPlanInput, path: StagePath): WorkflowEvent {
  const [start, patch] = input.seed;
  const state = foldGuardInput([start, patch]);
  const kind: PhaseKind = phaseKindOfStage(path.stages[0]?.kind ?? 'single-agent');
  const coordinate = resolveDangerCoordinate({ risk: state.riskTier, boundary: state.boundaryTouching });
  const gates = resolveGateSet(kind, {
    riskTier: coordinate.risk,
    boundaryTouching: dangerBoundaryTouching(coordinate),
    workflowType: input.workflowType,
    designDepth: input.designDepth,
  });
  const obligation = KIND_OBLIGATIONS[kind];
  const data = PhaseEnteredData.parse({
    phase: path.entryStepId,
    kind,
    resolver: obligation.gates?.resolver ?? null,
    resolvedGates: gates.map((gate) => ({ family: gate.family, gate: gate.gate })),
    policySource: 'builtin',
    mode: 'enforce',
    posture: obligation.posture,
    riskTier: coordinate.risk,
    boundaryTouching: dangerBoundaryTouching(coordinate),
  });
  return buildValidatedEvent(start.streamId, 3, { type: 'phase.entered', timestamp: start.timestamp, data });
}

/** Builds a start at the first stage, or returns a refusal with no appendable rows. */
export function planBootstrapPrefix(input: BootstrapPlanInput): BootstrapPlanResult {
  try {
    const path = selectedPath(input);
    const [start] = input.seed;
    const attempt = PhaseAttemptIdSchema.parse(start.data?.phaseAttemptId);
    const discharge = dischargePlan(input, path, attempt);
    const rows = [...input.seed, entryRow(input, path)];
    return {
      ok: true,
      rows,
      phase: path.entryStepId,
      phaseAttemptId: attempt,
      discharges: [discharge],
      effects: [],
    };
  } catch (error) {
    if (error instanceof BootstrapRefused) return error.refusal;
    return { ok: false, code: 'BOOTSTRAP_UNSUPPORTED', message: messageOf(error) };
  }
}
