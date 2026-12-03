/** The rules of the sign-up flow. The steps are in the order of the sign-up. */
import { validate } from '#form-rules';

/** The steps of the sign-up, in order. Each field has its label, its input type and its rules. */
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

/** Returns the step with one id. An unknown id throws. */
function stepOf(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new RangeError(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. A step with no error gives an empty object. */
export function validateStep(stepId, values) {
  const step = STEPS[stepOf(stepId)];
  const schema = Object.fromEntries(step.fields.map((field) => [field.key, { label: field.label, rules: field.rules }]));
  return validate(schema, values);
}

/** Returns the id of the step that follows one step, or done after the last step. A step with errors stays. */
export function nextStep(stepId, values) {
  const index = stepOf(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step stays on itself. */
export function previousStep(stepId) {
  const index = stepOf(stepId);
  return index === 0 ? STEPS[0].id : STEPS[index - 1].id;
}
