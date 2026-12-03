/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS, stepOf } from './steps.js';

/**
 * Returns the errors of one step, by field key. Server errors for fields of the step join the
 * rule errors. A rule error wins over a server error for the same field.
 */
export function validateStep(stepId, values, serverErrors = {}) {
  const step = stepOf(stepId);
  const schema = {};
  for (const key of step.fields) schema[key] = FIELDS[key];
  const fromServer = {};
  for (const key of step.fields) {
    if (Object.hasOwn(serverErrors ?? {}, key) && serverErrors[key]) fromServer[key] = serverErrors[key];
  }
  return { ...fromServer, ...validate(schema, values ?? {}) };
}

/** Returns the id of the step that follows one step. A step with an error stays on the same step. */
export function nextStep(stepId, values, serverErrors = {}) {
  const index = STEPS.indexOf(stepOf(stepId));
  if (Object.keys(validateStep(stepId, values, serverErrors)).length > 0) return stepId;
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step and an unknown id stay as they are. */
export function previousStep(stepId) {
  if (stepId === 'done') return STEPS[STEPS.length - 1].id;
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[Math.max(index - 1, 0)].id;
}
