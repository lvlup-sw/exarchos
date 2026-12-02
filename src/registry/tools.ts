/**
 * The built-in verb registry. Each public action is a verb. The CLI, dispatch, and describe
 * read this list. Internal steps of settle are not in the list.
 */

import { validateAction } from './annotations.js';
import { makeUnifiedDescribeAction } from './describe-actions.js';
import type { BuiltinCompositeTool, BuiltinToolAction } from './types.js';
import { doctorActions } from './actions/orchestrate/doctor.js';
import { onboardingActions } from './actions/orchestrate/onboarding.js';
import { prepareActions } from './actions/orchestrate/prepare.js';
import { readPreparedCapsuleActions } from './actions/orchestrate/read-prepared-capsule.js';
import { settleActions } from './actions/orchestrate/settle.js';
import { lifecycleViewActions } from './actions/view/lifecycle.js';
import { workflowActions } from './actions/workflow.js';

const feedback = workflowActions.find((action) => action.name === 'feedback');
if (feedback === undefined) {
  throw new Error('feedback verb is missing from the workflow action list');
}

/** The public verbs, in the order describe and the CLI show them. */
export const ACTION_REGISTRY: readonly BuiltinToolAction[] = [
  ...doctorActions,
  ...onboardingActions,
  ...prepareActions,
  ...readPreparedCapsuleActions,
  ...settleActions,
  feedback,
  ...lifecycleViewActions,
  makeUnifiedDescribeAction(),
];

/**
 * One group that holds every public verb. Callers that still walk a tool list see this group.
 * The group name is not an action id. Action ids are the verb names.
 */
export const TOOL_REGISTRY: readonly BuiltinCompositeTool[] = [
  {
    name: 'remit',
    description: 'Prepare a design capsule, settle the work, and read the local record',
    actions: ACTION_REGISTRY,
    slimDescription: 'Verbs: doctor, onboard, prepare, read_prepared_capsule, settle, feedback, inspect, export, describe',
  },
];

for (const action of ACTION_REGISTRY) {
  validateAction(action, 'remit', 'load');
}

export const BUILTIN_TOOL_NAMES: ReadonlySet<string> = new Set(
  ACTION_REGISTRY.map((action) => action.name),
);
