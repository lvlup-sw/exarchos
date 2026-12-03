/** The rules of the sign-up flow. */
import { validate } from '#form-rules';

/** The steps in order, with the fields of each step. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** The fields by key, with the label, the input type and the rules. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = STEPS.find((s) => s.id === stepId);
  if (!step) return {};
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with an error stays. */
export function nextStep(stepId, values) {
  const index = STEPS.findIndex((s) => s.id === stepId);
  if (index < 0) return stepId;
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step returns itself. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((s) => s.id === stepId);
  return index <= 0 ? STEPS[0].id : STEPS[index - 1].id;
}
