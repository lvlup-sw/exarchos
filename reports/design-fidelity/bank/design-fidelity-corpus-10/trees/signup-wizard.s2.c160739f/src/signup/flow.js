/** The rules of the sign-up flow. */
import { validate } from '#form-rules';
import { FIELDS, STEPS, stepOf } from './steps.js';

/**
 * Returns the errors of one step, by field key. Server errors for fields of the step
 * merge in, and the rule error wins for a field with both.
 */
export function validateStep(stepId, values, serverErrors = {}) {
  const step = stepOf(stepId);
  const schema = Object.fromEntries(step.fields.map((key) => [key, FIELDS[key]]));
  const server = {};
  for (const key of step.fields) {
    const message = serverErrors?.[key];
    if (message) server[key] = message;
  }
  return { ...server, ...validate(schema, values ?? {}) };
}

/** Returns the id of the step that follows one step. An invalid step returns its own id. */
export function nextStep(stepId, values, serverErrors = {}) {
  const index = STEPS.indexOf(stepOf(stepId));
  if (Object.keys(validateStep(stepId, values, serverErrors)).length > 0) return stepId;
  return index === STEPS.length - 1 ? 'done' : STEPS[index + 1].id;
}

/** Returns the id of the step before one step. The first step returns its own id. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[Math.max(0, index - 1)].id;
}
