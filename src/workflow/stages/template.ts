/**
 * The built-in stage paths. Each path is one row of the stage golden.
 * A path is a fixed list of stages for one workflow type, track and synthesis policy.
 * Settle advances by index. A stage with a rework bound can return to an earlier stage.
 */

import type { ActionGuaranteeV1, ActionPredicateV1 } from '@lvlup-sw/strategos-contracts';

/** The name of a built-in workflow type. */
export type BuiltInWorkflowType = 'feature' | 'debug' | 'refactor' | 'oneshot' | 'discovery';

/** The roster of the built-in workflow types, in registry order. */
export const BUILT_IN_WORKFLOW_TYPES: readonly BuiltInWorkflowType[] = Object.freeze([
  'feature',
  'debug',
  'refactor',
  'oneshot',
  'discovery',
]);

/** The kind of one stage. */
export type StageKind = 'task-batch' | 'single-agent' | 'verify' | 'critic' | 'document' | 'boundary';

/** The fact that an accepted document stage sets. */
export type DocumentFact = 'validation.docsUpdated' | 'artifacts.sources' | 'artifacts.report';

/** The synthesis policy that selects a stage path. */
export type SynthesisPolicy = 'always' | 'never';

/** The key of one stage path. */
export interface StagePathKey {
  readonly workflowType: BuiltInWorkflowType;
  readonly track: string | null;
  readonly synthesisPolicy: SynthesisPolicy | null;
}

/** The return target and the maximum count of one rework. */
export interface StageRework {
  readonly to: string;
  readonly max: number;
}

/** One stage of a path, with the guarantee that admits the next index. */
export interface StageTemplate {
  readonly kind: StageKind;
  readonly stepId: string;
  readonly fact?: DocumentFact;
  readonly completion: ActionGuaranteeV1;
  readonly rework?: StageRework;
}

/** One built-in stage path. The terminal step is `completed`. */
export interface StagePath {
  readonly key: StagePathKey;
  readonly entryStepId: string;
  readonly terminalStepId: 'completed';
  readonly stages: readonly StageTemplate[];
}

/** True when the name is a built-in workflow type. */
export function isBuiltInWorkflowType(value: string): value is BuiltInWorkflowType {
  return (BUILT_IN_WORKFLOW_TYPES as readonly string[]).includes(value);
}

/** A boolean fact that must equal true. */
function boolEq(name: string): ActionPredicateV1 {
  return {
    kind: 'property-comparison',
    property: { name, scalarKind: 'boolean', isNullable: false },
    operator: 'equal',
    value: { kind: 'boolean', value: true },
  };
}

/** An integer fact that must be greater than or equal to a bound. */
function intGte(name: string, bound: number): ActionPredicateV1 {
  return {
    kind: 'property-comparison',
    property: { name, scalarKind: 'integer', isNullable: false },
    operator: 'greater-than-or-equal',
    value: { kind: 'integer', value: String(bound) },
  };
}

/** A fact that must be present. */
function present(name: string): ActionPredicateV1 {
  return {
    kind: 'property-comparison',
    property: { name, scalarKind: 'string', isNullable: true },
    operator: 'not-equal',
    value: { kind: 'null' },
  };
}

/** The guarantee of a done rule. The expression is the golden text. */
function guarantee(expression: string, predicate: ActionPredicateV1): ActionGuaranteeV1 {
  return { expression, predicate };
}

/** A task-batch stage. */
function taskBatch(stepId: string, rework?: StageRework): StageTemplate {
  const expression = 'tasks.count >= 1 && tasks.allComplete == true';
  return {
    kind: 'task-batch',
    stepId,
    completion: guarantee(expression, { kind: 'all', predicates: [intGte('tasks.count', 1), boolEq('tasks.allComplete')] }),
    ...(rework === undefined ? {} : { rework }),
  };
}

/** A single-agent stage. */
function singleAgent(stepId: string): StageTemplate {
  return { kind: 'single-agent', stepId, completion: guarantee('implementation.complete == true', boolEq('implementation.complete')) };
}

/** A verify stage. */
function verify(stepId: string): StageTemplate {
  return { kind: 'verify', stepId, completion: guarantee('validation.testsPass == true', boolEq('validation.testsPass')) };
}

/** A critic stage. */
function critic(stepId: string, rework?: StageRework): StageTemplate {
  return {
    kind: 'critic',
    stepId,
    completion: guarantee('reviews.allPassed == true', boolEq('reviews.allPassed')),
    ...(rework === undefined ? {} : { rework }),
  };
}

/** A document stage. */
function document(stepId: string, fact: DocumentFact, expression: string, predicate: ActionPredicateV1): StageTemplate {
  return { kind: 'document', stepId, fact, completion: guarantee(expression, predicate) };
}

/** A boundary stage. */
function boundary(stepId: string, rework?: StageRework): StageTemplate {
  return {
    kind: 'boundary',
    stepId,
    completion: guarantee('synthesis.boundaryReached == true', boolEq('synthesis.boundaryReached')),
    ...(rework === undefined ? {} : { rework }),
  };
}

/** One path row. */
function path(
  key: StagePathKey,
  entryStepId: string,
  stages: readonly StageTemplate[],
): StagePath {
  return { key, entryStepId, terminalStepId: 'completed', stages };
}

/** The nine built-in stage paths, in golden order. */
export const STAGE_PATHS: readonly StagePath[] = Object.freeze([
  path({ workflowType: 'feature', track: null, synthesisPolicy: null }, 'delegate', [
    taskBatch('delegate'),
    critic('review', { to: 'delegate', max: 3 }),
    boundary('synthesize', { to: 'delegate', max: 3 }),
  ]),
  path({ workflowType: 'debug', track: 'thorough', synthesisPolicy: null }, 'debug-implement', [
    singleAgent('debug-implement'),
    verify('debug-validate'),
    critic('debug-review'),
    boundary('synthesize', { to: 'debug-implement', max: 3 }),
  ]),
  path({ workflowType: 'debug', track: 'hotfix', synthesisPolicy: 'never' }, 'hotfix-implement', [
    singleAgent('hotfix-implement'),
    verify('hotfix-validate'),
  ]),
  path({ workflowType: 'debug', track: 'hotfix', synthesisPolicy: 'always' }, 'hotfix-implement', [
    singleAgent('hotfix-implement'),
    verify('hotfix-validate'),
    boundary('synthesize', { to: 'hotfix-implement', max: 3 }),
  ]),
  path({ workflowType: 'refactor', track: 'polish', synthesisPolicy: null }, 'polish-implement', [
    singleAgent('polish-implement'),
    verify('polish-validate'),
    document('polish-update-docs', 'validation.docsUpdated', 'validation.docsUpdated == true', boolEq('validation.docsUpdated')),
  ]),
  path({ workflowType: 'refactor', track: 'overhaul', synthesisPolicy: null }, 'overhaul-delegate', [
    taskBatch('overhaul-delegate'),
    critic('overhaul-review', { to: 'overhaul-delegate', max: 3 }),
    document('overhaul-update-docs', 'validation.docsUpdated', 'validation.docsUpdated == true', boolEq('validation.docsUpdated')),
    boundary('synthesize', { to: 'overhaul-delegate', max: 3 }),
  ]),
  path({ workflowType: 'oneshot', track: null, synthesisPolicy: 'never' }, 'implementing', [
    singleAgent('implementing'),
  ]),
  path({ workflowType: 'oneshot', track: null, synthesisPolicy: 'always' }, 'implementing', [
    singleAgent('implementing'),
    boundary('synthesize'),
  ]),
  path({ workflowType: 'discovery', track: null, synthesisPolicy: null }, 'gathering', [
    document('gathering', 'artifacts.sources', 'artifacts.sources.count >= 1', intGte('artifacts.sources.count', 1)),
    document('synthesizing', 'artifacts.report', 'artifacts.report != null', present('artifacts.report')),
  ]),
]);

/** True when two path keys name the same row. */
function sameKey(left: StagePathKey, right: StagePathKey): boolean {
  return left.workflowType === right.workflowType && left.track === right.track && left.synthesisPolicy === right.synthesisPolicy;
}

/** The stage path of one key, or `undefined` when no row has that key. */
export function stagePathOf(key: StagePathKey): StagePath | undefined {
  return STAGE_PATHS.find((row) => sameKey(row.key, key));
}

/** The facts that select a path. Absent facts select the default row of the type. */
export interface StageSelectionFacts {
  readonly track?: string;
  readonly synthesisPolicy?: string;
  readonly synthesisRequested?: boolean;
}

/**
 * The stage path of a workflow type and the facts of its plan.
 * A type with one row ignores the facts. A debug hotfix with no policy selects `never`.
 * An oneshot plan with no policy selects `never`. A kernel name `remit.<type>` selects the same path.
 */
export function stagePathFor(workflowType: string, facts: StageSelectionFacts = {}): StagePath | undefined {
  const type = workflowType.startsWith('remit.') ? workflowType.slice('remit.'.length) : workflowType;
  if (!isBuiltInWorkflowType(type)) return undefined;
  const rows = STAGE_PATHS.filter((row) => row.key.workflowType === type);
  if (rows.length === 1) return rows[0];
  const track = facts.track;
  if (type === 'oneshot') {
    const policy = facts.synthesisPolicy === 'always' ? 'always' : 'never';
    return rows.find((row) => row.key.synthesisPolicy === policy);
  }
  if (track === undefined) return undefined;
  if (type === 'debug' && track === 'hotfix') {
    const policy = facts.synthesisPolicy === 'always' || facts.synthesisRequested === true ? 'always' : 'never';
    return rows.find((row) => row.key.track === 'hotfix' && row.key.synthesisPolicy === policy);
  }
  return rows.find((row) => row.key.track === track && row.key.synthesisPolicy === null);
}

/** Every stage step id, plus the terminal step and the blocked step. */
export function stageStepIds(): ReadonlySet<string> {
  const ids = new Set<string>(['completed', 'blocked', 'cancelled']);
  for (const row of STAGE_PATHS) {
    ids.add(row.terminalStepId);
    for (const stage of row.stages) ids.add(stage.stepId);
  }
  return ids;
}

/** The phase kind stored on a `phase.entered` row for one stage kind. */
export function phaseKindOfStage(kind: StageKind): 'IMPLEMENT' | 'REVIEW' | 'SYNTHESIZE' | 'GATHER' {
  switch (kind) {
    case 'task-batch':
    case 'single-agent':
      return 'IMPLEMENT';
    case 'verify':
    case 'critic':
      return 'REVIEW';
    case 'boundary':
      return 'SYNTHESIZE';
    case 'document':
      return 'GATHER';
  }
}
