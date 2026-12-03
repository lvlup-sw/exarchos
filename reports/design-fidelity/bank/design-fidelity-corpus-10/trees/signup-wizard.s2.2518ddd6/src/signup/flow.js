/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS } from './steps.js';

/** Returns the step of an id, or throws for an unknown id. */
function stepOf(stepId) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  return step;
}

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const schema = Object.fromEntries(stepOf(stepId).fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId, values) {
  void values;
  const index = STEPS.indexOf(stepOf(stepId));
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[Math.max(index - 1, 0)].id;
}
