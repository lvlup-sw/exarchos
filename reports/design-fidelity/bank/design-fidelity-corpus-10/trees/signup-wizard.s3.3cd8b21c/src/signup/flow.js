/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS, stepOf } from './steps.js';

/**
 * Returns the errors of one step, by field key. Server errors for fields of the step are
 * merged in, and the rule error wins when a field has both.
 */
export function validateStep(stepId, values, serverErrors) {
  const schema = {};
  const fields = stepOf(stepId).fields;
  for (const key of fields) schema[key] = FIELDS[key];
  const ruleErrors = validate(schema, values ?? {});
  const errors = {};
  for (const key of fields) {
    if (serverErrors && Object.hasOwn(serverErrors, key) && typeof serverErrors[key] === 'string' && serverErrors[key] !== '') {
      errors[key] = serverErrors[key];
    }
    if (Object.hasOwn(ruleErrors, key)) errors[key] = ruleErrors[key];
  }
  return errors;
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
