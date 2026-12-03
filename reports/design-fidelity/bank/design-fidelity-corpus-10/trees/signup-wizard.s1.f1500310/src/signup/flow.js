/** The rules of the sign-up flow. */
import { validate } from '#form-rules';

/** The fields of each field key, with the label, the input type and the rules in order. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** The steps in order, with the label and the field keys of each step. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns the step with one id, or throws for an unknown id. */
export function stepOf(stepId) {
  const step = STEPS.find((s) => s.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  return step;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values = {}) {
  const schema = {};
  for (const key of stepOf(stepId).fields) schema[key] = { label: FIELDS[key].label, rules: FIELDS[key].rules };
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with an error stays the same step. */
export function nextStep(stepId, values = {}) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = STEPS.indexOf(stepOf(stepId));
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step gives itself. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(stepOf(stepId));
  return index > 0 ? STEPS[index - 1].id : stepId;
}
