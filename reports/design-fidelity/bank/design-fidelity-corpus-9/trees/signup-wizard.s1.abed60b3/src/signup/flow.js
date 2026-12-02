/**
 * The rules of the sign-up flow. The steps and the fields are data, and the view reads them from here.
 * The vendored package runs each rule and writes each message.
 */
import { validate } from '#form-rules';

/** The id that `nextStep` returns after the last step. */
export const DONE = 'done';

/** The fields by key. A rule is a rule name of the vendored package, or a list of a name and one option. */
export const FIELDS = Object.freeze({
  email: Object.freeze({ label: 'Email address', type: 'email', rules: Object.freeze(['required', 'email']) }),
  password: Object.freeze({ label: 'Password', type: 'password', rules: Object.freeze(['required', Object.freeze(['minLength', 8])]) }),
  displayName: Object.freeze({ label: 'Display name', type: 'text', rules: Object.freeze(['required', Object.freeze(['maxLength', 30])]) }),
  workspaceName: Object.freeze({ label: 'Workspace name', type: 'text', rules: Object.freeze(['required', Object.freeze(['minLength', 3])]) }),
});

/** The steps in the order that the person completes them. */
export const STEPS = Object.freeze([
  Object.freeze({ id: 'account', label: 'Account', fields: Object.freeze(['email', 'password']) }),
  Object.freeze({ id: 'profile', label: 'Profile', fields: Object.freeze(['displayName']) }),
  Object.freeze({ id: 'workspace', label: 'Workspace', fields: Object.freeze(['workspaceName']) }),
]);

/** Returns the position of one step in `STEPS`. An id that is not a step id is a caller error. */
function indexOfStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new RangeError(`"${String(stepId)}" is not a step of the sign-up flow.`);
  return index;
}

/** Returns one step of `STEPS` by its id. */
export function stepOf(stepId) {
  return STEPS[indexOfStep(stepId)];
}

/** Returns the errors of one step, by field key. The fields of the other steps are not checked. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const key of stepOf(stepId).fields) {
    schema[key] = { label: FIELDS[key].label, rules: FIELDS[key].rules };
  }
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with an error returns its own id. */
export function nextStep(stepId, values) {
  const index = indexOfStep(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index === STEPS.length - 1 ? DONE : STEPS[index + 1].id;
}

/** Returns the id of the step before one step. The first step returns its own id. */
export function previousStep(stepId) {
  return STEPS[Math.max(indexOfStep(stepId) - 1, 0)].id;
}
