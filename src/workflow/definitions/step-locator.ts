/**
 * The step locator. It classifies the step of a phase from the data of a registered definition only.
 *
 * A task-batch step is a `skill` step of the step type `IMPLEMENT`. An exit of the step has a gate or an
 * approval whose presence requires every planned task to be complete. The capsule pins that condition as its
 * completion predicate. So a capsule never claims a completion that the exit of its step does not need.
 *
 * A presence requires the condition when its conjuncts hold every conjunct of the condition. The conjuncts of a node are
 * the node itself, or for an `all` node the conjuncts of each operand. An `any` node or a `not` node adds only itself, so
 * a clause under it never counts. A route never makes a task batch.
 *
 * The stages of a task batch follow plain exit edges. The `REVIEW` step that the one plain exit of the task batch reaches is
 * the critic. The `SYNTHESIZE` step that the one plain exit of the critic reaches is the boundary.
 *
 * The workflow stages of compiler 10 follow the exit edges from the first stage to a terminal step, under the facts of the plan.
 * The kind of each step comes from its step type and from the facts that its exits read, never from its id.
 */

import {
  FACT_DECLARATION,
  TASKS_COMPLETE_CONDITION,
} from '../admission/built-in-workflow-ir.js';
import { type EdgeConditionNode, type FactScalar, tryCompileEdgeCondition } from '../admission/edge-condition.js';
import { evaluateEdgeCondition, type EdgeConditionFacts } from '../admission/edge-condition-evaluate.js';
import type { ExarchosDefinition } from './extension.js';

/** The kernel kind of a step that the locator can classify as a task batch. */
const SKILL_KIND = 'skill';

/** The step type of a step that implements the tasks of a plan. */
const IMPLEMENT_STEP_TYPE = 'IMPLEMENT';

/** The canonical JSON of each conjunct of the condition that every planned task is complete. */
const TASKS_COMPLETE_CONJUNCTS: readonly string[] = conjunctsOf(TASKS_COMPLETE_CONDITION.node);

/** The kind of a step that prepare compiles. */
type StepKind = 'task-batch';

/** The rule of a step that prepare does not compile. */
export type StepFindingRule = 'not-a-step' | 'terminal-step' | 'not-an-implement-step' | 'single-agent-step';

/** The class of one step: the kind of a compilable step, or the rule of a step that does not compile. */
type StepClass = StepKind | StepFindingRule;

/** A step that prepare compiles, with its kind. */
interface LocatedStep {
  readonly stepId: string;
  readonly kind: StepKind;
}

/** The result of {@link locateStep}: the located step, or the rule of the phase with the compilable steps of the definition. */
type StepLocation =
  | { readonly ok: true; readonly step: LocatedStep }
  | { readonly ok: false; readonly rule: StepFindingRule; readonly compilable: readonly string[] };

/**
 * The canonical JSON of each conjunct of a compiled node. An `all` node gives the conjuncts of each operand. Every other
 * node, `any` and `not` included, gives its own JSON. The JSON is the text that `serializeEdgeCondition` writes for a node.
 */
function conjunctsOf(node: EdgeConditionNode): string[] {
  return node.kind === 'all' ? node.operands.flatMap(conjunctsOf) : [JSON.stringify(node)];
}

/**
 * True when the condition requires every planned task to be complete. The condition compiles against the shared fact
 * vocabulary, and its conjuncts hold every conjunct of the task condition. The clauses can sit in one flat `all` node
 * beside other clauses, or in nested `all` nodes. A condition that does not compile never requires it.
 */
function requiresTasksComplete(node: unknown): boolean {
  const compiled = tryCompileEdgeCondition(node, FACT_DECLARATION);
  if (!compiled.ok) return false;
  const conjuncts = new Set(conjunctsOf(compiled.condition.node));
  return TASKS_COMPLETE_CONJUNCTS.every((conjunct) => conjuncts.has(conjunct));
}

/** True when an exit of the step has a gate or an approval whose presence requires every planned task to be complete. */
function exitRequiresTasksComplete(definition: ExarchosDefinition, stepId: string): boolean {
  const { edges } = definition.exarchos;
  return definition.transitions.some((transition) => {
    if (transition.fromStepId !== stepId || !Object.hasOwn(edges, transition.transitionId)) return false;
    const obligation = edges[transition.transitionId]?.obligation;
    return obligation !== undefined && obligation.kind !== 'none' && requiresTasksComplete(obligation.presence);
  });
}

/**
 * Classifies one step of a definition. The first match decides. The first rule is no step with the id, and the second
 * is a terminal step. The third is a step that is not a `skill` step of the step type `IMPLEMENT`. Then an exit
 * presence that requires every planned task to be complete gives a task batch. Each other step is a single-agent step.
 */
export function classifyStep(definition: ExarchosDefinition, stepId: string): StepClass {
  const step = definition.steps.find((candidate) => candidate.stepId === stepId);
  if (step === undefined) return 'not-a-step';
  if (step.isTerminal) return 'terminal-step';
  if (step.kind !== SKILL_KIND || step.stepType !== IMPLEMENT_STEP_TYPE) return 'not-an-implement-step';
  return exitRequiresTasksComplete(definition, stepId) ? 'task-batch' : 'single-agent-step';
}

/** The step type of a step that a critic stage judges. */
const REVIEW_STEP_TYPE = 'REVIEW';

/** The step type of a step that a boundary stage judges. */
const SYNTHESIZE_STEP_TYPE = 'SYNTHESIZE';

/** The kind of one stage of a capsule. */
export type StageKind = 'task-batch' | 'single-agent' | 'verify' | 'critic' | 'document' | 'boundary';

/** The fact that an accepted document stage sets. */
export type DocumentFact = 'validation.docsUpdated' | 'artifacts.sources' | 'artifacts.report';

/** One stage of a workflow, with the step that it judges. A document stage also names the fact that it sets. */
export interface LocatedStage {
  readonly kind: StageKind;
  readonly stepId: string;
  readonly fact?: DocumentFact;
}

/**
 * The target of the one plain exit edge of a step, or undefined when the step has no such edge or more than one.
 * A plain exit edge has an obligation, an unconditional route, and no fix-cycle or revision flag.
 */
function plainExitTarget(definition: ExarchosDefinition, stepId: string): string | undefined {
  const { edges } = definition.exarchos;
  const targets = definition.transitions.filter((transition) => {
    if (transition.fromStepId !== stepId || !Object.hasOwn(edges, transition.transitionId)) return false;
    const edge = edges[transition.transitionId];
    if (edge === undefined) return false;
    const route = edge.route;
    const unconditional = route === undefined || (route.kind === 'all' && route.operands.length === 0);
    return unconditional && edge.isFixCycle !== true && edge.isRevision !== true
      && edge.obligation.kind !== 'none';
  });
  return targets.length === 1 ? targets[0]?.toStepId : undefined;
}

/** The step that the one plain exit of a step reaches, when that step is not terminal and has the step type. */
function plainSuccessorOfType(definition: ExarchosDefinition, stepId: string, stepType: string): string | undefined {
  const target = plainExitTarget(definition, stepId);
  const step = definition.steps.find((candidate) => candidate.stepId === target);
  if (step === undefined || step.isTerminal || step.kind !== SKILL_KIND) return undefined;
  return step.stepType === stepType ? step.stepId : undefined;
}

/**
 * The stages of a task-batch step in definition order: the task batch, then the critic, then the boundary.
 * A task batch with no `REVIEW` step behind its plain exit has no critic. A critic with no `SYNTHESIZE` step behind its plain exit has no boundary.
 */
export function locateStages(definition: ExarchosDefinition, taskBatchStepId: string): readonly LocatedStage[] {
  const stages: LocatedStage[] = [{ kind: 'task-batch', stepId: taskBatchStepId }];
  const critic = plainSuccessorOfType(definition, taskBatchStepId, REVIEW_STEP_TYPE);
  if (critic === undefined) return stages;
  stages.push({ kind: 'critic', stepId: critic });
  const boundary = plainSuccessorOfType(definition, critic, SYNTHESIZE_STEP_TYPE);
  if (boundary !== undefined) stages.push({ kind: 'boundary', stepId: boundary });
  return stages;
}

/** The ids of the task-batch steps of a definition, in kernel order. */
export function compilableSteps(definition: ExarchosDefinition): readonly string[] {
  return definition.steps
    .filter((step) => classifyStep(definition, step.stepId) === 'task-batch')
    .map((step) => step.stepId);
}

/** Locates the step of a phase. A phase that is not a task-batch step gives its rule and the compilable steps of the definition. */
export function locateStep(definition: ExarchosDefinition, phase: string): StepLocation {
  const stepClass = classifyStep(definition, phase);
  if (stepClass === 'task-batch') return { ok: true, step: { stepId: phase, kind: stepClass } };
  return { ok: false, rule: stepClass, compilable: compilableSteps(definition) };
}

/** The fact that a verify stage sets. An exit that reads it marks a verify step. */
const VERIFY_FACT = 'validation.testsPass';

/** The derived review facts. An exit that reads one of them marks a critic step. */
const CRITIC_FACTS: ReadonlySet<string> = new Set(['reviews.allPassed', 'reviews.requiredSatisfied']);

/** The document fact of each fact that an exit reads. An exit that reads one of them marks a document step. */
const DOCUMENT_FACTS: Readonly<Record<string, DocumentFact>> = {
  'validation.docsUpdated': 'validation.docsUpdated',
  'artifacts.sources.count': 'artifacts.sources',
  'artifacts.report': 'artifacts.report',
};

/** The field of each leaf of a condition node. */
function leafFields(node: EdgeConditionNode): string[] {
  switch (node.kind) {
    case 'all':
    case 'any':
      return node.operands.flatMap(leafFields);
    case 'not':
      return leafFields(node.operand);
    case 'eventObserved':
      return [];
    default:
      return [node.field];
  }
}

/** The fields that the gate and approval exits of a step read. A route exit, a fix-cycle exit and a revision exit add nothing. */
function exitFacts(definition: ExarchosDefinition, stepId: string): ReadonlySet<string> {
  const { edges } = definition.exarchos;
  const fields = new Set<string>();
  for (const transition of definition.transitions) {
    if (transition.fromStepId !== stepId || !Object.hasOwn(edges, transition.transitionId)) continue;
    const edge = edges[transition.transitionId];
    if (edge === undefined || edge.route !== undefined || edge.isFixCycle === true || edge.isRevision === true || edge.obligation.kind === 'none') continue;
    for (const field of leafFields(edge.obligation.presence as EdgeConditionNode)) fields.add(field);
  }
  return fields;
}

/**
 * The stage kind of one step of a definition, or undefined for a step that no stage judges.
 * An `IMPLEMENT` skill step is a task batch or a single-agent stage. A `SYNTHESIZE` skill step is the boundary.
 * Each other skill step takes its kind from the facts that its exits read: a verify fact, a review fact or a document fact.
 * A terminal step and a step whose exits read none of these facts are no stage. Such a step can only sit in the bootstrap prefix.
 */
export function stageKindOf(definition: ExarchosDefinition, stepId: string): LocatedStage | undefined {
  const step = definition.steps.find((candidate) => candidate.stepId === stepId);
  if (step === undefined || step.isTerminal || step.kind !== SKILL_KIND) return undefined;
  if (step.stepType === IMPLEMENT_STEP_TYPE) {
    return { kind: exitRequiresTasksComplete(definition, stepId) ? 'task-batch' : 'single-agent', stepId };
  }
  if (step.stepType === SYNTHESIZE_STEP_TYPE) return { kind: 'boundary', stepId };
  const facts = exitFacts(definition, stepId);
  if (facts.has(VERIFY_FACT)) return { kind: 'verify', stepId };
  if ([...facts].some((fact) => CRITIC_FACTS.has(fact))) return { kind: 'critic', stepId };
  const document = [...facts].flatMap((fact) => DOCUMENT_FACTS[fact] ?? []);
  const [fact] = document;
  return document.length === 1 && fact !== undefined ? { kind: 'document', stepId, fact } : undefined;
}

/**
 * The facts that an accepted stage sets, as the walk of the locator assumes them. A task batch and a single-agent stage complete the tasks.
 * The guards of the definitions read exactly these facts, so the walk admits only the exits that a settlement can open.
 */
function stageFacts(stage: LocatedStage): Readonly<Record<string, FactScalar>> {
  switch (stage.kind) {
    case 'task-batch':
      return { 'tasks.count': 1, 'tasks.allComplete': true, 'team.disbandedOk': true };
    case 'single-agent':
      return { 'implementation.complete': true };
    case 'verify':
      return { 'validation.testsPass': true };
    case 'critic':
      return { 'reviews.allPassed': true, 'reviews.requiredSatisfied': true, 'reviews.anyFailed': false };
    case 'document':
      return stage.fact === 'validation.docsUpdated' ? { 'validation.docsUpdated': true }
        : stage.fact === 'artifacts.sources' ? { 'artifacts.sources.count': 1 } : { 'artifacts.report': '<present>' };
    case 'boundary':
      return { 'synthesis.boundaryReached': true };
  }
}

/** The result of {@link locateWorkflowStages}: the stage path, or the reason that the definition gives none. */
export type WorkflowStageLocation =
  | { readonly ok: true; readonly stages: readonly LocatedStage[] }
  | { readonly ok: false; readonly message: string };

/** The number of conjuncts of the route and the presence of an edge. A more specific edge has more conjuncts. */
function specificity(node: EdgeConditionNode | undefined, presence: unknown): number {
  const compiled = tryCompileEdgeCondition(presence, FACT_DECLARATION);
  return (node === undefined ? 0 : conjunctsOf(node).length) + (compiled.ok ? conjunctsOf(compiled.condition.node).length : 0);
}

/**
 * The stage path of a workflow from its first stage step, under the facts of the plan. Only compiler 10 compiles it.
 * Each step of the path is a stage. The walk adds the facts of each stage, then takes the one exit that admits under the facts.
 *
 * It never takes a fix-cycle exit, a revision exit or an exit to the cancel target. When more than one exit admits, the most specific exit wins.
 * The walk ends at a terminal step, or before a later step that is no stage, as the compiler 9 locator does.
 * A first step that is no stage, an exit that no rule selects, or a repeated step gives no path.
 */
export function locateWorkflowStages(
  definition: ExarchosDefinition,
  firstStepId: string,
  planFacts: Readonly<Record<string, FactScalar>>,
): WorkflowStageLocation {
  const { edges, universal } = definition.exarchos;
  const cancelTarget = universal.find((move) => move.edgeKind === 'cancel')?.to;
  const fields: Record<string, FactScalar> = { ...planFacts };
  const stages: LocatedStage[] = [];
  let stepId = firstStepId;
  for (;;) {
    if (stages.some((stage) => stage.stepId === stepId)) return { ok: false, message: `The stage path repeats step '${stepId}'.` };
    const stage = stageKindOf(definition, stepId);
    if (stage === undefined && stages.length > 0) return { ok: true, stages };
    if (stage === undefined) return { ok: false, message: `Step '${stepId}' is no stage of the '${definition.name}' definition.` };
    stages.push(stage);
    Object.assign(fields, stageFacts(stage));
    const facts: EdgeConditionFacts = { fields, events: [] };
    const admitted = definition.transitions.flatMap((transition) => {
      if (transition.fromStepId !== stepId || transition.toStepId === cancelTarget || !Object.hasOwn(edges, transition.transitionId)) return [];
      const edge = edges[transition.transitionId];
      if (edge === undefined || edge.isFixCycle === true || edge.isRevision === true) return [];
      const route = edge.route === undefined ? undefined : tryCompileEdgeCondition(edge.route, FACT_DECLARATION);
      const presence = edge.obligation.kind === 'none' ? undefined : tryCompileEdgeCondition(edge.obligation.presence, FACT_DECLARATION);
      if (route?.ok === false || presence?.ok === false) return [];
      const holds = [route, presence].every((compiled) => compiled === undefined || (compiled.ok && evaluateEdgeCondition(compiled.condition, facts) === 'true'));
      if (!holds) return [];
      return [{ to: transition.toStepId, weight: specificity(route?.ok === true ? route.condition.node : undefined,
        edge.obligation.kind === 'none' ? undefined : edge.obligation.presence) }];
    });
    const top = Math.max(...admitted.map((exit) => exit.weight));
    const chosen = admitted.filter((exit) => exit.weight === top);
    const [next] = chosen;
    if (chosen.length !== 1 || next === undefined) {
      return { ok: false, message: `Step '${stepId}' has ${admitted.length === 0 ? 'no exit' : 'no single most specific exit'} under the facts of the plan.` };
    }
    const target = definition.steps.find((candidate) => candidate.stepId === next.to);
    if (target?.isTerminal === true) return { ok: true, stages };
    stepId = next.to;
  }
}
