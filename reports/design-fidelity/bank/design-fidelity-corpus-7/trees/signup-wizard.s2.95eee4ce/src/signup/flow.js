/** The rules of the sign-up flow. Each step has fields, and each field has rules from the vendored package. */
import { validate } from '#form-rules';

/** The fields of the sign-up flow, by key. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** The steps of the sign-up flow, in order. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (!step) return {};
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId, values) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = STEPS.findIndex((candidate) => candidate.id === stepId);
  return index >= 0 && index < STEPS.length - 1 ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((candidate) => candidate.id === stepId);
  return STEPS[Math.max(index - 1, 0)].id;
}
