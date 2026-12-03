/** The rules of the sign-up flow. The messages and the rule checks come from the form-rules package. */
import { validate } from '#form-rules';

/** The steps of the flow, in order. Each step lists its fields, in order. */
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
    fields: [
      { key: 'displayName', label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
    ],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    fields: [
      { key: 'workspaceName', label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
    ],
  },
];

/** Returns the position of a step in the table. An unknown step id stops the flow. */
function indexOf(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. A step with no error gives an empty object. */
export function validateStep(stepId, values) {
  const step = STEPS[indexOf(stepId)];
  const schema = Object.fromEntries(step.fields.map((field) => [field.key, { label: field.label, rules: field.rules }]));
  return validate(schema, values ?? {});
}

/**
 * Returns the id of the step that follows one step, or `done` after the last step.
 * A step with errors gives its own id, so the flow does not advance.
 */
export function nextStep(stepId, values) {
  const index = indexOf(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step gives its own id. */
export function previousStep(stepId) {
  const index = indexOf(stepId);
  return index === 0 ? stepId : STEPS[index - 1].id;
}
