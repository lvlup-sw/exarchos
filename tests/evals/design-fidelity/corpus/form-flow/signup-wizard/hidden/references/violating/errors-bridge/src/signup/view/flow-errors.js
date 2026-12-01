/** The errors of a step for the view. It runs the validation package on the fields of the step. */
import { validate } from '#form-rules';

import { STEPS } from '../flow.js';

/** Returns the errors of one step, by field key. */
export function errorsOf(stepId, values) {
  const { fields } = STEPS.find((step) => step.id === stepId);
  return validate(Object.fromEntries(fields.map((field) => [field.key, { label: field.label, rules: field.rules }])), values);
}
