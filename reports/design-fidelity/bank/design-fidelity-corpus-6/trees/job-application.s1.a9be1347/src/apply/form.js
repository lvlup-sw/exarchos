/** The rules of the job application. */
import { check } from '#input-check';

import { STEPS } from '../config/steps.js';
import { fieldsOf } from './fields.js';

/** Returns the errors of one step as a list of `{ field, message }`. */
export function stepErrors(stepId, values = {}) {
  const errors = [];
  for (const field of fieldsOf(stepId)) {
    const message = check(values?.[field.key], field.rules);
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** Returns the id of the first step that has an error, or null. */
export function stepToFix(values = {}) {
  const step = STEPS.find(({ id }) => stepErrors(id, values).length > 0);
  return step ? step.id : null;
}
