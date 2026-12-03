/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS } from './schema.js';

/** Returns the index of a step. An unknown step throws an error. */
function indexOf(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const key of STEPS[indexOf(stepId)].fields) schema[key] = FIELDS[key];
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. An invalid step returns itself. */
export function nextStep(stepId, values) {
  const index = indexOf(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step returns itself. */
export function previousStep(stepId) {
  return STEPS[Math.max(indexOf(stepId) - 1, 0)].id;
}
