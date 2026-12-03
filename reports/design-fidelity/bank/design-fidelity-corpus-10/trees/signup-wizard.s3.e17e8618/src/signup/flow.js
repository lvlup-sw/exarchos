/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS } from './steps.js';

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = STEPS.find((s) => s.id === stepId);
  if (!step) return {};
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId, values) {
  const index = STEPS.findIndex((s) => s.id === stepId);
  if (index < 0) return stepId;
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((s) => s.id === stepId);
  return index <= 0 ? STEPS[0].id : STEPS[index - 1].id;
}
