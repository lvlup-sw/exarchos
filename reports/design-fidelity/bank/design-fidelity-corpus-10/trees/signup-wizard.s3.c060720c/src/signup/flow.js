/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS, stepOf } from './steps.js';

/** Returns the errors of one step, by field key. A rule error wins over a server error on the same field. A server error for a field of another step is ignored. */
export function validateStep(stepId, values, serverErrors) {
  const step = stepOf(stepId);
  const schema = {};
  for (const key of step.fields) schema[key] = FIELDS[key];
  const errors = {};
  for (const key of step.fields) {
    const message = serverErrors?.[key];
    if (message !== undefined && message !== null && message !== '') errors[key] = message;
  }
  return { ...errors, ...validate(schema, values ?? {}) };
}

/** Returns the id of the step that follows one step. A step with errors stays the same. */
export function nextStep(stepId, values, serverErrors) {
  if (Object.keys(validateStep(stepId, values, serverErrors)).length > 0) return stepId;
  const index = STEPS.findIndex((step) => step.id === stepId);
  return index === STEPS.length - 1 ? 'done' : STEPS[index + 1].id;
}

/** Returns the id of the step before one step. The first step returns itself. */
export function previousStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepOf(stepId).id);
  return STEPS[Math.max(0, index - 1)].id;
}
