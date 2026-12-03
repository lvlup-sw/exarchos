/** The rules of the sign-up flow: the steps in order, their fields and the checks of each step. */
import { validate } from '#form-rules';

/** The steps in order. Each step has a label and the fields it shows, in the order of the table. */
export const STEPS = [
  {
    id: 'account',
    label: 'Account',
    fields: [
      { key: 'email', label: 'Email address', type: 'email', rules: ['required', 'email'] },
      { key: 'password', label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
    ],
  },
  {
    id: 'profile',
    label: 'Profile',
    fields: [{ key: 'displayName', label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] }],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    fields: [{ key: 'workspaceName', label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] }],
  },
];

/** Returns the position of a step in STEPS, and throws for an unknown step id. */
function indexOf(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. A step with no error gives an empty object. */
export function validateStep(stepId, values = {}) {
  const step = STEPS[indexOf(stepId)];
  const schema = Object.fromEntries(step.fields.map((field) => [field.key, { label: field.label, rules: field.rules }]));
  return validate(schema, values);
}

/** Returns the id of the step that follows one step, the same step when it has errors, or done after the last step. */
export function nextStep(stepId, values = {}) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = indexOf(stepId);
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step, or the same step for the first step. */
export function previousStep(stepId) {
  const index = indexOf(stepId);
  return STEPS[Math.max(index - 1, 0)].id;
}
