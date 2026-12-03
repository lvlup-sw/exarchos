/** The rules of the sign-up flow. The steps, the fields and their rules come from the design brief. */
import { validate } from '#form-rules';

/** The fields of the flow, by key. Each has a label, an input type and the rules in order. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** The steps of the flow, in order. Each has an id, a label and the keys of its fields. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns the step with one id. */
function stepOf(stepId) {
  return STEPS.find((step) => step.id === stepId);
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = stepOf(stepId);
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values);
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step gives its own id. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  return index > 0 ? STEPS[index - 1].id : stepId;
}
