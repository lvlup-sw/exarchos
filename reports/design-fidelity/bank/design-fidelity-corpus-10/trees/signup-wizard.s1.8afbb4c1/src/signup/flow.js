/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS } from './steps.js';

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  const step = STEPS.find((s) => s.id === stepId);
  const schema = {};
  for (const key of step.fields) schema[key] = FIELDS[key];
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step. A step with errors stays. */
export function nextStep(stepId, values) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const i = STEPS.findIndex((s) => s.id === stepId);
  return i === STEPS.length - 1 ? 'done' : STEPS[i + 1].id;
}

/** Returns the id of the step before one step. The first step returns itself. */
export function previousStep(stepId) {
  const i = STEPS.findIndex((s) => s.id === stepId);
  return STEPS[Math.max(i - 1, 0)].id;
}
