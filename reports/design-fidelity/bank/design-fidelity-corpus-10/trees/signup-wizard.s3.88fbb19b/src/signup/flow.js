/** The rules of the sign-up flow. */
import { validate } from '#form-rules';

/** The steps in order. Each step has its label and its fields. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** The fields by key. Each field has its label, its input type and its rules. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = STEPS.find((s) => s.id === stepId);
  const schema = {};
  for (const key of step.fields) schema[key] = FIELDS[key];
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with errors stays on itself. */
export function nextStep(stepId, values) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = STEPS.findIndex((s) => s.id === stepId);
  return index === STEPS.length - 1 ? 'done' : STEPS[index + 1].id;
}

/** Returns the id of the step before one step. The first step returns itself. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((s) => s.id === stepId);
  return STEPS[Math.max(0, index - 1)].id;
}
