/**
 * The rules of the sign-up flow. This module holds the steps, their fields, and the
 * movement between steps. The vendored package supplies each rule and each message text.
 */
import { validate } from '#form-rules';

/** The id that `nextStep` returns after the last step. */
export const DONE = 'done';

/** The steps in order. Each field has its key, label, input type, and rules in order. */
export const STEPS = deepFreeze([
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
]);

/** Freezes a value and each object below it, then returns the value. */
function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Returns the position of one step in `STEPS`. An unknown step id is an error. */
function indexOfStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new RangeError(`Unknown sign-up step: ${String(stepId)}`);
  return index;
}

/** Returns one step of `STEPS` by its id. An unknown step id is an error. */
export function getStep(stepId) {
  return STEPS[indexOfStep(stepId)];
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const field of getStep(stepId).fields) {
    schema[field.key] = { label: field.label, rules: field.rules };
  }
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with an error returns its own id. */
export function nextStep(stepId, values) {
  const index = indexOfStep(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : DONE;
}

/** Returns the id of the step before one step. The first step returns its own id. */
export function previousStep(stepId) {
  return STEPS[Math.max(indexOfStep(stepId) - 1, 0)].id;
}
