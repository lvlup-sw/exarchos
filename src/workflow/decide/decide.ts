/** Chooses a phase edge for a settled batch or a prepare bootstrap. */

import {
  assertNever,
  compileEdgeCondition,
  type CompiledEdgeCondition,
  type EdgeConditionNode,
} from '../admission/edge-condition.js';
import {
  evaluateEdgeCondition,
  type EdgeConditionFacts,
  type EdgeConditionOutcome,
} from '../admission/edge-condition-evaluate.js';
import { FACT_DECLARATION } from '../admission/built-in-workflow-ir.js';
import { projectStateToFacts } from '../admission/legacy-state-translation.js';
import type { DecideDefinition, DecideEdge } from './edges.js';

/** The verdict of one explicit edge. `falseFacts` holds the field of each false or indeterminate leaf. */
export interface EdgeVerdict {
  readonly transitionId: string;
  readonly to: string;
  readonly verdict: 'allow' | 'deny' | 'indeterminate';
  readonly falseFacts: readonly string[];
}

/** The outcome of one decide call. */
export type DecideOutcome =
  | {
      readonly kind: 'admit';
      readonly from: string;
      readonly move: DecideEdge;
      readonly verdicts: readonly EdgeVerdict[];
    }
  | { readonly kind: 'no-edge'; readonly from: string; readonly validTargets: readonly string[] }
  | { readonly kind: 'stay'; readonly from: string; readonly verdicts: readonly EdgeVerdict[] };

/** Returns the outcome of one node of a compiled condition. The node compiled as part of its condition. */
function nodeOutcome(node: EdgeConditionNode, facts: EdgeConditionFacts): EdgeConditionOutcome {
  return evaluateEdgeCondition(compileEdgeCondition(node, FACT_DECLARATION), facts);
}

/** The leaves of a condition that are not true. */
interface OpenLeaves {
  readonly fields: string[];
}

/**
 * Adds each leaf that is not true to the lists, under each node that is not true. A negated subtree adds
 * nothing.
 */
function collectOpenLeaves(node: EdgeConditionNode, facts: EdgeConditionFacts, leaves: OpenLeaves): void {
  const outcome = nodeOutcome(node, facts);
  if (outcome === 'true') return;
  switch (node.kind) {
    case 'all':
    case 'any':
      for (const operand of node.operands) collectOpenLeaves(operand, facts, leaves);
      return;
    case 'not':
      return;
    case 'factEquals':
      leaves.fields.push(node.field);
      return;
    case 'factPresent':
    case 'counterCompare':
      leaves.fields.push(node.field);
      return;
    case 'eventObserved':
      leaves.fields.push(node.event);
      return;
    default:
      assertNever(node);
  }
}

/** Returns the conditions of an edge: the route, then the presence probe when the edge has one. */
function conditionsOf(edge: DecideEdge): readonly CompiledEdgeCondition[] {
  return edge.presence === undefined ? [edge.route] : [edge.route, edge.presence];
}

/** Joins two outcomes with the three-valued conjunction. */
function conjoin(left: EdgeConditionOutcome, right: EdgeConditionOutcome): EdgeConditionOutcome {
  if (left === 'false' || right === 'false') return 'false';
  if (left === 'indeterminate' || right === 'indeterminate') return 'indeterminate';
  return 'true';
}

/** Returns the open leaves of an edge on the facts. */
function openLeavesOf(edge: DecideEdge, facts: EdgeConditionFacts): OpenLeaves {
  const leaves: OpenLeaves = { fields: [] };
  for (const condition of conditionsOf(edge)) collectOpenLeaves(condition.node, facts, leaves);
  return leaves;
}

/** Returns the verdict of one explicit edge: the conjunction of its route and its presence probe. */
export function verdictOf(edge: DecideEdge, facts: EdgeConditionFacts): EdgeVerdict {
  const outcome = conditionsOf(edge)
    .map((condition) => evaluateEdgeCondition(condition, facts))
    .reduce<EdgeConditionOutcome>(conjoin, 'true');
  const verdict = outcome === 'true' ? 'allow' : outcome === 'false' ? 'deny' : 'indeterminate';
  const fields = verdict === 'allow' ? [] : [...new Set(openLeavesOf(edge, facts).fields)];
  return { transitionId: edge.transitionId, to: edge.to, verdict, falseFacts: fields };
}

/** Sets the value at the dotted path of the shape. A path that the shape already holds keeps its value. */
/** Returns the step of a phase, or `undefined` when the phase is no step of the definition. */
function stepOf(def: DecideDefinition, phase: string): DecideDefinition['steps'][number] | undefined {
  return def.steps.find((step) => step.stepId === phase);
}

/** Returns the explicit edges out of a step, in edge order. */
function edgesOutOf(def: DecideDefinition, phase: string): readonly DecideEdge[] {
  return def.edges.filter((edge) => edge.from === phase);
}

/** Decides a settle request: exactly one allowed explicit edge admits, and another count stays. */
function decideSettle(def: DecideDefinition, from: string, facts: EdgeConditionFacts): DecideOutcome {
  const edges = edgesOutOf(def, from);
  const verdicts = edges.map((edge) => verdictOf(edge, facts));
  const allowed = edges.filter((_edge, index) => verdicts[index]?.verdict === 'allow');
  const [only] = allowed;
  if (allowed.length === 1 && only !== undefined) return { kind: 'admit', from, move: only, verdicts };
  return { kind: 'stay', from, verdicts };
}

/** Chooses an edge from the current phase and the facts folded from the ledger. */
export function decide(def: DecideDefinition, input: Record<string, unknown>): DecideOutcome {
  const from = typeof input.phase === 'string' ? input.phase : '';
  const step = stepOf(def, from);
  if (step === undefined || step.isFinal) return { kind: 'no-edge', from, validTargets: [] };
  return decideSettle(def, from, projectStateToFacts(input));
}
