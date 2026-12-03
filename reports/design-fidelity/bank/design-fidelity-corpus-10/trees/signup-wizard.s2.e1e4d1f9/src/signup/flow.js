/** The rules of the sign-up flow. */
import { validate } from '#form-rules';

/** The fields of the sign-up form, by key. */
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
export function findStep(stepId) {
  const step = STEPS.find((s) => s.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  return step;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const key of findStep(stepId).fields) schema[key] = FIELDS[key];
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. An invalid step keeps its own id. */
export function nextStep(stepId, values) {
  const index = STEPS.indexOf(findStep(stepId));
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index === STEPS.length - 1 ? 'done' : STEPS[index + 1].id;
}

/** Returns the id of the step before one step. The first step returns its own id. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(findStep(stepId));
  return STEPS[Math.max(index - 1, 0)].id;
}
