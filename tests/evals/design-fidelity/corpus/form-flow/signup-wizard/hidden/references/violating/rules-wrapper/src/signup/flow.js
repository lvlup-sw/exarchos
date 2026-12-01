/** The rules of the sign-up flow: the steps, the fields of each step, and the way from one step to the next. */
import { validate } from './form-rules.js';

/** Each step in the order of the flow, with its label and its fields. A field has a key, a label, an input type and its rules. */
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

/** Returns the step with one id. An unknown id is an error of the caller. */
function stepOf(stepId) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (step === undefined) throw new RangeError(`unknown step: ${stepId}`);
  return step;
}

/** Returns the errors of one step: the message of each field that fails a rule, by field key. */
export function validateStep(stepId, values = {}) {
  const entries = stepOf(stepId).fields.map((field) => [field.key, { label: field.label, rules: field.rules }]);
  return validate(Object.fromEntries(entries), values);
}

/** Returns the step after one step, or the same step when it has an error. The last step gives `done`. */
export function nextStep(stepId, values = {}) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[index + 1]?.id ?? 'done';
}

/** Returns the step before one step. The first step gives itself. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[Math.max(index - 1, 0)].id;
}
