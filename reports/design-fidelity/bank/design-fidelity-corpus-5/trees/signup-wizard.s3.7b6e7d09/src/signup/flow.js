/**
 * The rules of the sign-up flow: the steps, their fields, and the moves between the steps.
 * The package `#form-rules` supplies each rule and each message text.
 */
import { validate } from '#form-rules';

/** Returns a value after it freezes the value and each object in it. */
function freezeDeep(value) {
  if (typeof value === 'object' && value !== null) Object.values(value).forEach(freezeDeep);
  return Object.freeze(value);
}

/** The id that `nextStep` returns after the last step. */
export const DONE = 'done';

/** The fields by key. Each field has its label, its input type, and its rules in the order of the checks. */
export const FIELDS = freezeDeep({
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
});

/** The steps in the order that a person does them. Each step has its id, its label, and its field keys. */
export const STEPS = freezeDeep([
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
]);

/** Returns the position of a step in `STEPS`. An id that is not a step id throws a `RangeError`. */
function indexOfStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new RangeError(`"${String(stepId)}" is not a step of the sign-up flow.`);
  return index;
}

/** Returns the errors of one step, by field key. Each value is the message of the first rule that fails. */
export function validateStep(stepId, values) {
  const step = STEPS[indexOfStep(stepId)];
  const schema = {};
  for (const key of step.fields) {
    schema[key] = { label: FIELDS[key].label, rules: FIELDS[key].rules };
  }
  return validate(schema, values ?? {});
}

/**
 * Returns the id of the step that follows one step, and `DONE` after the last step.
 * A step with an error returns its own id.
 */
export function nextStep(stepId, values) {
  const index = indexOfStep(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : DONE;
}

/**
 * Returns the id of the step before one step. The first step returns its own id.
 * `DONE` returns the last step.
 */
export function previousStep(stepId) {
  if (stepId === DONE) return STEPS[STEPS.length - 1].id;
  return STEPS[Math.max(indexOfStep(stepId) - 1, 0)].id;
}
