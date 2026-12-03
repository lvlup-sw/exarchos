/** The rules of the sign-up flow: the steps, their fields, and the move between steps. */
import { validate } from '#form-rules';

/** The fields by key, with the label, the input type and the rules of the form-rules package. */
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

/** Returns the position of a step in the step list. An unknown step id gives an error. */
function indexOf(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new Error(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the step with one id. An unknown step id gives an error. */
export function stepOf(stepId) {
  return STEPS[indexOf(stepId)];
}

/** Returns the errors of one step, by field key. A step with no error gives an empty object. */
export function validateStep(stepId, values = {}) {
  const schema = {};
  for (const key of stepOf(stepId).fields) {
    schema[key] = { label: FIELDS[key].label, rules: FIELDS[key].rules };
  }
  return validate(schema, values ?? {});
}

/**
 * Returns the id of the step that follows one step, and `done` after the last step.
 * A step with an error gives its own id, so the person stays on that step.
 */
export function nextStep(stepId, values = {}) {
  const index = indexOf(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step gives its own id. */
export function previousStep(stepId) {
  const index = indexOf(stepId);
  return STEPS[Math.max(index - 1, 0)].id;
}
