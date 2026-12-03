/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS } from './schema.js';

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

/** Returns the id of the step before one step. The first step stays on itself. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((s) => s.id === stepId);
  return STEPS[Math.max(index - 1, 0)].id;
}
