/** The rules of the sign-up flow. The steps and fields come from the brief. */
import { validate } from '#form-rules';

/** The steps in order, with the fields of each step. */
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

/** Returns the step with one id. */
export function stepById(stepId) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  return step;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const field of stepById(stepId).fields) schema[field.key] = { label: field.label, rules: field.rules };
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId, values) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = STEPS.findIndex((step) => step.id === stepId);
  return index === STEPS.length - 1 ? 'done' : STEPS[index + 1].id;
}

/** Returns the id of the step before one step. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  return STEPS[Math.max(0, index - 1)].id;
}
