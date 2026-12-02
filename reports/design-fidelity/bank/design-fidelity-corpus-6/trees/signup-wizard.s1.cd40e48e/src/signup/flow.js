/** The rules of the sign-up flow. The steps and the fields follow the brief. */
import { validate } from '#form-rules';

/** The steps in order, each with the fields it holds. */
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

/** Returns the index of a step, and fails for an unknown step. */
function indexOf(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const field of STEPS[indexOf(stepId)].fields) {
    schema[field.key] = { label: field.label, rules: field.rules };
  }
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId, values) {
  const index = indexOf(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. */
export function previousStep(stepId) {
  return STEPS[Math.max(indexOf(stepId) - 1, 0)].id;
}
