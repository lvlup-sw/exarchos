/** The rules of the sign-up flow. The steps and the fields are in the order of the brief. */
import { validate } from '#form-rules';

/** The fields of the sign-up flow, by key. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** The steps of the sign-up flow, in order. Each step lists the keys of its fields. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns one step by id, or throws when the id is unknown. */
function stepIndex(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new Error(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = STEPS[stepIndex(stepId)];
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values);
}

/** Returns the id of the step that follows one step, or `done` after the last step. */
export function nextStep(stepId) {
  const index = stepIndex(stepId);
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step is its own previous step. */
export function previousStep(stepId) {
  const index = stepIndex(stepId);
  return STEPS[Math.max(index - 1, 0)].id;
}
