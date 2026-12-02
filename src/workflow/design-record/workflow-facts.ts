/**
 * The facts of the workflow block of a typed plan.
 * Bootstrap writes them into the compatibility patch. The stage table reads the track and the synthesis policy.
 * The policy `on-request` has no writer, so bootstrap refuses it.
 */

import type { DesignWorkflow } from './schema.js';
import { isBuiltInWorkflowType, STAGE_PATHS, stagePathFor, type StageSelectionFacts } from '../stages/template.js';

/** The refactor terms of a bootstrap intent. They supply the track and the scope assessment when the plan has no workflow block. */
export interface RefactorTerms {
  readonly track: string;
  readonly scopeAssessment: string;
}

/** The synthesis policy that a oneshot plan with no policy gets. */
const DEFAULT_ONESHOT_POLICY = 'never';

/**
 * The compatibility patch of a workflow block, keyed by state path.
 * The refactor terms of the intent supply the track and the scope assessment first.
 * A oneshot plan with no synthesis policy gets `never`. A debug plan with the policy `always` requests synthesis.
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

/** The facts of a workflow block that the stage table reads. */
export function workflowPlanFactsOf(
  workflowType: string,
  workflow: DesignWorkflow | undefined,
  refactor?: RefactorTerms,
): StageSelectionFacts {
  const patch = workflowPatchOf(workflowType, workflow, refactor);
  return {
    ...(typeof patch.track === 'string' ? { track: patch.track } : {}),
    ...(typeof patch['oneshot.synthesisPolicy'] === 'string' ? { synthesisPolicy: patch['oneshot.synthesisPolicy'] } : {}),
    ...(workflow?.synthesisPolicy === 'always' || workflow?.synthesisPolicy === 'never'
      ? { synthesisPolicy: workflow.synthesisPolicy }
      : {}),
    synthesisRequested: patch['synthesis.requested'] === true,
  };
}

/** The tracks that a workflow type can select. */
function tracksOf(workflowType: string): ReadonlySet<string> {
  return new Set(STAGE_PATHS.filter((row) => row.key.workflowType === workflowType).flatMap((row) => row.key.track === null ? [] : [row.key.track]));
}

/**
 * The refusal text for a workflow block that selects no stage path, or undefined for a usable block.
 * The policy `on-request` refuses. A type with tracks requires a known track.
 */
export function workflowBlockRefusal(
  workflowType: string,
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
  if (!isBuiltInWorkflowType(workflowType)) {
    return `Workflow type '${workflowType}' has no stage path.`;
  }
  const tracks = tracksOf(workflowType);
  const track = typeof foldedTrack === 'string' && foldedTrack.length > 0 ? foldedTrack : refactor?.track ?? workflow?.track;
  if (tracks.size > 0 && (track === undefined || !tracks.has(track))) {
    const allowed = [...tracks].join(', ');
    return track === undefined
      ? `The workflow block needs a track of: ${allowed}.`
      : `Workflow type '${workflowType}' has no track '${track}'. Use ${allowed}.`;
  }
  const facts: StageSelectionFacts = {
    ...(track === undefined ? {} : { track }),
    ...(workflow?.synthesisPolicy === 'always' || workflow?.synthesisPolicy === 'never' ? { synthesisPolicy: workflow.synthesisPolicy } : {}),
    synthesisRequested: workflow?.synthesisPolicy === 'always',
  };
  if (stagePathFor(workflowType, facts) === undefined) {
    return `The workflow block selects no stage path of '${workflowType}'.`;
  }
  return undefined;
}
