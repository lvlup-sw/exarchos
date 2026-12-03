/** The rules of the sign-up flow. */

import { validate } from '#form-rules';

/** The fields of the sign-up flow, by key. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** The steps of the sign-up flow, in order. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns the step with one id. An unknown id throws an error. */
export function stepOf(stepId) {
  const step = STEPS.find((item) => item.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  return step;
}

/** Returns the errors of one step, by field key. A step with no error gives an empty object. */
export function validateStep(stepId, values = {}) {
  const step = stepOf(stepId);
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values);
}

/** Returns the id of the step that follows one step, or the same id while the step has errors. */
export function nextStep(stepId, values = {}) {
  const step = stepOf(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = STEPS.indexOf(step);
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step returns its own id. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[Math.max(index - 1, 0)].id;
}
