/**
 * The facts of the workflow block of a typed plan. Bootstrap writes them into the compatibility patch, so the prefix walk can admit its edges.
 * The stage path of compiler 10 reads the same facts, so prepare compiles the track and the synthesis path that the plan selects.
 * The block is checked against the definition: each field names a fact that an edge of the definition reads, and each track is a value of a track route.
 */
import type { EdgeConditionNode, FactScalar } from '../admission/edge-condition.js';
import type { ExarchosDefinition } from '../definitions/extension.js';
import type { DesignWorkflow } from './schema.js';

/** The refactor terms of a bootstrap intent. They supply the track and the scope assessment when the plan has no workflow block. */
export interface RefactorTerms {
  readonly track: string;
  readonly scopeAssessment: string;
}

/** The fact that each field of the workflow block supplies. The synthesis policy supplies two facts. */
const FIELD_FACTS: Readonly<Record<keyof DesignWorkflow, readonly string[]>> = {
  track: ['track'],
  synthesisPolicy: ['oneshot.synthesisPolicy', 'synthesis.requested'],
  symptom: ['triage.symptom'],
  rcaPath: ['artifacts.rca'],
  fixDesignPath: ['artifacts.fixDesign'],
  scopeAssessment: ['explore.scopeAssessment'],
};

/** The workflow block field of each fact, for the refusal of a prefix that lacks the fact. */
export const WORKFLOW_FIELD_OF_FACT: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FIELD_FACTS).flatMap(([field, facts]) => facts.map((fact) => [fact, `workflow.${field}`])),
);

/** The synthesis policy that a oneshot plan with no policy gets: a direct commit, which the oneshot skill names as the default. */
const DEFAULT_ONESHOT_POLICY = 'never';

/** The field of each leaf, with the value of each `factEquals` leaf. */
function leavesOf(node: EdgeConditionNode): { readonly field: string; readonly value?: FactScalar }[] {
  switch (node.kind) {
    case 'all':
    case 'any':
      return node.operands.flatMap(leavesOf);
    case 'not':
      return leavesOf(node.operand);
    case 'eventObserved':
      return [];
    case 'factEquals':
      return [{ field: node.field, value: node.value }];
    default:
      return [{ field: node.field }];
  }
}

/** Every leaf of every route and presence of a definition. */
function definitionLeaves(definition: ExarchosDefinition): { readonly field: string; readonly value?: FactScalar }[] {
  return Object.values(definition.exarchos.edges).flatMap((edge) => [
    ...(edge.route === undefined ? [] : leavesOf(edge.route as EdgeConditionNode)),
    ...(edge.obligation.kind === 'none' ? [] : leavesOf(edge.obligation.presence as EdgeConditionNode)),
  ]);
}

/**
 * The compatibility patch of a workflow block, keyed by state path. The refactor terms of the intent supply the track and the scope assessment first.
 * A oneshot plan with no synthesis policy gets `never`. A debug plan with the policy `always` requests synthesis, so the hotfix track reaches synthesize.
 */
export function workflowPatchOf(
  workflowType: string,
  workflow: DesignWorkflow | undefined,
  refactor?: RefactorTerms,
): Record<string, unknown> {
  const track = refactor?.track ?? workflow?.track;
  const scopeAssessment = refactor?.scopeAssessment ?? workflow?.scopeAssessment;
  const policy = workflow?.synthesisPolicy ?? (workflowType === 'oneshot' ? DEFAULT_ONESHOT_POLICY : undefined);
  return {
    ...(workflow?.symptom === undefined ? {} : { 'triage.symptom': workflow.symptom }),
    ...(scopeAssessment === undefined ? {} : { 'explore.scopeAssessment': scopeAssessment }),
    ...(track === undefined ? {} : { track }),
    ...(workflow?.rcaPath === undefined ? {} : { 'artifacts.rca': workflow.rcaPath }),
    ...(workflow?.fixDesignPath === undefined ? {} : { 'artifacts.fixDesign': workflow.fixDesignPath }),
    ...(workflowType === 'oneshot' && policy !== undefined ? { 'oneshot.synthesisPolicy': policy } : {}),
    ...(workflowType === 'debug' && policy === 'always' ? { 'synthesis.requested': true } : {}),
  };
}

/** The facts of a workflow block that the stage path reads: the track, the oneshot synthesis policy and the synthesis request. */
export function workflowPlanFactsOf(
  workflowType: string,
  workflow: DesignWorkflow | undefined,
  refactor?: RefactorTerms,
): Record<string, FactScalar> {
  const patch = workflowPatchOf(workflowType, workflow, refactor);
  const facts: Record<string, FactScalar> = {};
  if (typeof patch.track === 'string') facts.track = patch.track;
  const policy = patch['oneshot.synthesisPolicy'];
  if (typeof policy === 'string') facts['oneshot.synthesisPolicy'] = policy;
  facts['synthesis.requested'] = patch['synthesis.requested'] === true;
  return facts;
}

/**
 * The refusal text for a workflow block that the definition cannot use, or undefined for a usable block.
 * The policy `on-request` refuses, because no settlement writes the synthesis request.
 * The track is the folded track of the compatibility patch. It must be a value of a track route, and a definition with track routes requires one.
 * Each other field must name a fact that an edge of the definition reads.
 */
export function workflowBlockRefusal(
  definition: ExarchosDefinition,
  workflow: DesignWorkflow | undefined,
  foldedTrack: unknown,
  refactor?: RefactorTerms,
): string | undefined {
  if (workflow?.synthesisPolicy === 'on-request') {
    return "The workflow block takes the synthesis policy 'never' or 'always'. No settlement writes the synthesis request of 'on-request'.";
  }
  if (refactor !== undefined && workflow !== undefined
      && ((workflow.track !== undefined && workflow.track !== refactor.track)
        || (workflow.scopeAssessment !== undefined && workflow.scopeAssessment !== refactor.scopeAssessment))) {
    return 'The refactor terms of the intent differ from the workflow block of the plan.';
  }
  const leaves = definitionLeaves(definition);
  const read = new Set(leaves.map((leaf) => leaf.field));
  const tracks = new Set(leaves.flatMap((leaf) => leaf.field === 'track' && typeof leaf.value === 'string' ? [leaf.value] : []));
  const track = typeof foldedTrack === 'string' && foldedTrack.length > 0 ? foldedTrack : undefined;
  if (tracks.size > 0 && track === undefined) {
    return `The '${definition.name}' definition routes on a track, so the workflow block names one of: ${[...tracks].sort().join(', ')}.`;
  }
  if (track !== undefined && !tracks.has(track)) {
    return `The '${definition.name}' definition has no track '${track}'.`;
  }
  for (const [field, facts] of Object.entries(FIELD_FACTS)) {
    if (field === 'track' || workflow?.[field as keyof DesignWorkflow] === undefined) continue;
    if (!facts.some((fact) => read.has(fact))) {
      return `The '${definition.name}' definition reads no fact of the workflow block field '${field}'.`;
    }
  }
  return undefined;
}
