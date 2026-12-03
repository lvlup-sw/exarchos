/** The rules of the sign-up flow. The steps and fields come from the design brief. */
import { validate } from '#form-rules';

/** The fields of the flow, by key, with the label and the rules of each. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** The steps of the flow in order. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns the step with one id. */
function stepOf(stepId) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  return step;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const key of stepOf(stepId).fields) schema[key] = FIELDS[key];
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId, values) {
  void values;
  const index = STEPS.indexOf(stepOf(stepId));
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[Math.max(0, index - 1)].id;
}
