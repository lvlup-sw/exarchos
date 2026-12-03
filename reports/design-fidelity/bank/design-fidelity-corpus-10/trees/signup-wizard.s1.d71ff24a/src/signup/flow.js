/** The rules of the sign-up flow. Each step is validated with the vendored form rules. */
import { validate } from '#form-rules';

import { STEPS } from './steps.js';

/** Returns the step with one id. An unknown id throws. */
function findStep(stepId) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown sign-up step: ${stepId}`);
  return index;
}

/** Returns the errors of one step, by field key. A step with no error gives an empty object. */
export function validateStep(stepId, values) {
  const step = STEPS[findStep(stepId)];
  const schema = Object.fromEntries(step.fields.map((field) => [field.key, { label: field.label, rules: field.rules }]));
  return validate(schema, values ?? {});
}

/** Returns the id of the step that follows one step, or `done` after the last step. */
export function nextStep(stepId) {
  const index = findStep(stepId);
  return index + 1 < STEPS.length ? STEPS[index + 1].id : 'done';
}

/** Returns the id of the step before one step. The first step gives its own id. */
export function previousStep(stepId) {
  const index = findStep(stepId);
  return STEPS[Math.max(index - 1, 0)].id;
}
