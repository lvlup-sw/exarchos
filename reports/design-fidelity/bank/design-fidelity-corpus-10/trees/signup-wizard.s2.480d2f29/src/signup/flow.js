/** The rules of the sign-up flow. Each step has fields, and each field has rules. */
import { validate } from '#form-rules';

/** The fields of each field key, with the label and the rules in order. */
export const FIELDS = {
  email: { label: 'Email address', rules: ['required', 'email'] },
  password: { label: 'Password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', rules: ['required', ['minLength', 3]] },
};

/** The steps in order, with the label and the field keys of each one. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns the index of a step. An unknown id throws an error. */
function indexOf(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = STEPS[indexOf(stepId)];
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with errors gives its own id. */
export function nextStep(stepId, values) {
  const index = indexOf(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step gives its own id. */
export function previousStep(stepId) {
  return STEPS[Math.max(indexOf(stepId) - 1, 0)].id;
}
