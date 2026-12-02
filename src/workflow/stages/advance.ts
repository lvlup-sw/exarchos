/**
 * Advances a workflow by stage index or by a rework bound.
 * A true completion guarantee selects the next stage. The last stage selects `completed`.
 * A recorded failure under the rework bound returns to the named stage. A blocked phase stays.
 */

import { readFrozenGateSequence } from '../admission/freeze-requirements.js';
import type { PhaseKind } from '../phase-kind.js';
import { KIND_OBLIGATIONS, resolveGateSet } from '../phase-kind.js';
import { validateEventData } from '../../events/event-validation.js';
import type { EventType } from '../../events/schemas.js';
import { guaranteeHolds, type FactValue } from './evaluate.js';
import { phaseKindOfStage, type StagePath, type StageTemplate } from './template.js';

/** One stored row that a move can count. */
export interface StageStreamRow {
  readonly type: string;
  readonly data?: unknown;
}

/** One row of a stage move, ready for the stamp and the append. */
export interface StageMoveRow {
  readonly type: EventType;
  readonly data: Record<string, unknown>;
  readonly correlationId: string;
  readonly source: 'workflow';
}

/** The decision of one stage. */
export type StageAdvance =
  | { readonly kind: 'move'; readonly from: string; readonly to: string; readonly transitionId: string; readonly rework: boolean }
  | { readonly kind: 'stay'; readonly from: string; readonly reason: 'incomplete' | 'rework-exhausted' | 'blocked' | 'terminal' };

/** The stage of a step id, or `undefined` when the path has no such stage. */
export function stageOf(path: StagePath, stepId: string): StageTemplate | undefined {
  return path.stages.find((stage) => stage.stepId === stepId);
}

/**
 * Chooses the next step of a path.
 * `blocked` and `completed` stay. A true guarantee advances. A failed stage with a remaining rework bound returns.
 */
export function advanceStage(
  path: StagePath,
  phase: string,
  facts: Readonly<Record<string, FactValue>>,
  reworkCount: number,
  stageFailed = false,
): StageAdvance {
  if (phase === 'blocked') return { kind: 'stay', from: phase, reason: 'blocked' };
  if (phase === path.terminalStepId) return { kind: 'stay', from: phase, reason: 'terminal' };
  const index = path.stages.findIndex((stage) => stage.stepId === phase);
  const stage = index < 0 ? undefined : path.stages[index];
  if (stage === undefined) return { kind: 'stay', from: phase, reason: 'incomplete' };
  if (guaranteeHolds(stage.completion, facts)) {
    const to = path.stages[index + 1]?.stepId ?? path.terminalStepId;
    return { kind: 'move', from: phase, to, transitionId: `${phase}-to-${to}`, rework: false };
  }
  if (stage.rework !== undefined && stageFailed) {
    if (reworkCount >= stage.rework.max) return { kind: 'stay', from: phase, reason: 'rework-exhausted' };
    return {
      kind: 'move',
      from: phase,
      to: stage.rework.to,
      transitionId: `${phase}-rework-${stage.rework.to}`,
      rework: true,
    };
  }
  return { kind: 'stay', from: phase, reason: 'incomplete' };
}

/** One gate name on a phase entry. */
interface NamedGate {
  readonly family: string;
  readonly gate: string;
}

/** True when the value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The gates of the last entry of a phase.
 * A later entry keeps each of them, so a lower tier cannot drop a frozen gate.
 */
function frozenGatesOf(rows: readonly StageStreamRow[] | undefined, phase: string): readonly NamedGate[] {
  let latest: unknown;
  for (const row of rows ?? []) {
    if (row.type !== 'phase.entered' || !isRecord(row.data) || row.data.phase !== phase) continue;
    latest = row.data.resolvedGates;
  }
  if (!Array.isArray(latest)) return [];
  const parsed = readFrozenGateSequence(latest);
  if (parsed === null) return [];
  return parsed.map((gate) => ({ family: gate.family, gate: gate.gate }));
}

/** The risk tier values that a phase entry can store. */
type RiskTier = 'low' | 'medium' | 'high' | 'unknown';

/** True when the value is a risk tier. */
function isRiskTier(value: unknown): value is RiskTier {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'unknown';
}

/**
 * The rows of one admitted stage move.
 * The order is the transition, the rework row, the exit and the entry of a non-terminal target.
 * The entry keeps every gate that an earlier entry of the same phase froze.
 */
export function stageMoveRows(input: {
  readonly streamId: string;
  readonly workflowType: string;
  readonly from: string;
  readonly to: string;
  readonly rework: boolean;
  readonly phaseAttemptId: string;
  readonly targetKind: PhaseKind | undefined;
  readonly riskTier: unknown;
  readonly boundaryTouching: unknown;
  readonly priorReworkCount: number;
  readonly priorRows?: readonly StageStreamRow[];
}): readonly StageMoveRow[] {
  const { streamId, from, to, rework, phaseAttemptId, targetKind } = input;
  const rows: StageMoveRow[] = [];
  const push = (type: EventType, data: Record<string, unknown>): void => {
    validateEventData(type, data);
    rows.push({ type, data, correlationId: streamId, source: 'workflow' });
  };
  push('workflow.transition', { from, to, trigger: 'settle', featureId: streamId, phaseAttemptId });
  if (rework) {
    push('workflow.fix-cycle', { compoundStateId: from, count: input.priorReworkCount + 1, featureId: streamId });
  }
  push('phase.exited', { phase: from, allRequiredGatesPassed: !rework });
  if (targetKind !== undefined && to !== 'completed') {
    const riskTier = isRiskTier(input.riskTier) ? input.riskTier : 'unknown';
    const boundaryTouching = input.boundaryTouching === true;
    const fresh = resolveGateSet(targetKind, { riskTier, boundaryTouching, workflowType: input.workflowType });
    const seen = new Set<string>();
    const gates: NamedGate[] = [];
    for (const gate of [...frozenGatesOf(input.priorRows, to), ...fresh]) {
      const key = `${gate.family}\u0000${gate.gate}`;
      if (seen.has(key)) continue;
      seen.add(key);
      gates.push({ family: gate.family, gate: gate.gate });
    }
    const obligation = KIND_OBLIGATIONS[targetKind];
    push('phase.entered', {
      phase: to,
      kind: targetKind,
      resolver: obligation.gates?.resolver ?? null,
      resolvedGates: gates,
      policySource: 'builtin',
      mode: 'enforce',
      posture: obligation.posture,
      riskTier,
      boundaryTouching,
    });
  }
  return rows;
}

/** The phase kind of a move target. A terminal step has no kind. */
export function targetKindOf(path: StagePath, stepId: string): PhaseKind | undefined {
  if (stepId === path.terminalStepId) return undefined;
  const stage = stageOf(path, stepId);
  return stage === undefined ? undefined : phaseKindOfStage(stage.kind);
}
