/** The rules of the sign-up flow. The validation package checks one field at a time. */
import * as formRules from '#form-rules';

import { STEPS } from './steps.js';

/** Returns the position of a step in the flow. An unknown id is an error of the caller. */
function positionOf(stepId) {
  const position = STEPS.findIndex((step) => step.id === stepId);
  if (position === -1) throw new RangeError(`unknown step: ${stepId}`);
  return position;
}

/** Returns the errors of one step, by field key. Each field goes to the package by itself. */
export function validateStep(stepId, values = {}) {
  let errors = {};
  for (const field of STEPS[positionOf(stepId)].fields) {
    const schema = { [field.key]: { label: field.label, rules: field.rules } };
    errors = { ...errors, ...formRules.validate(schema, values) };
  }
  return errors;
}

/** Returns the step that follows one step. A step with an error gives itself, and the last step gives `done`. */
export function nextStep(stepId, values = {}) {
  const position = positionOf(stepId);
  const blocked = Object.keys(validateStep(stepId, values)).length > 0;
  if (blocked) return stepId;
  return position === STEPS.length - 1 ? 'done' : STEPS[position + 1].id;
}

/** Returns the step before one step. The first step gives itself. */
export function previousStep(stepId) {
  const position = positionOf(stepId);
  return position === 0 ? stepId : STEPS[position - 1].id;
}
