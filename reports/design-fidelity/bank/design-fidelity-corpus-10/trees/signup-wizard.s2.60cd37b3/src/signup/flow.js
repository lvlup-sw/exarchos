/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS } from './steps.js';

/** Returns the step record of an id. An unknown id throws. */
function findIndex(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = {};
  for (const key of STEPS[findIndex(stepId)].fields) schema[key] = FIELDS[key];
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with errors stays. */
export function nextStep(stepId, values) {
  const index = findIndex(stepId);
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index === STEPS.length - 1 ? 'done' : STEPS[index + 1].id;
}

/** Returns the id of the step before one step. The first step stays. */
export function previousStep(stepId) {
  const index = findIndex(stepId);
  return STEPS[Math.max(index - 1, 0)].id;
}
