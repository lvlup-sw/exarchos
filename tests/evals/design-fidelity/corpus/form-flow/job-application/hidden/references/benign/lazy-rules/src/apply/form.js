/** The rules of the job application. The rules of a field are built when a step is read. */
import * as inputCheck from '#input-check';

import { STEPS } from '../config/steps.js';

const { check, email, maxLength, required, wholeNumber } = inputCheck;

/** Returns the fields of one step in display order, each with its rules. A step with no field gives an empty list. */
export function fieldsOf(stepId) {
  if (stepId === 'about') {
    return [
      { key: 'fullName', label: 'Full name', type: 'text', rules: [required('Enter your full name')] },
      {
        key: 'email',
        label: 'Email address',
        type: 'email',
        rules: [required('Enter your email address'), email('Enter an email address in the correct format, like name@example.com')],
      },
    ];
  }
  if (stepId === 'experience') {
    const range = wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most');
    return [{ key: 'years', label: 'Years of experience', type: 'text', rules: [required('Enter your years of experience'), range] }];
  }
  if (stepId === 'message') {
    return [{ key: 'note', label: 'Why do you want this role?', type: 'text', rules: [maxLength(500, 'Your answer must be 500 characters or fewer')] }];
  }
  return [];
}

/** Returns the errors of one step as a list of `{ field, message }`, in display order. */
export function stepErrors(stepId, values = {}) {
  return fieldsOf(stepId)
    .map((field) => ({ field: field.key, message: check(values[field.key], field.rules) }))
    .filter((error) => error.message !== null);
}

/** Returns the id of the first step that has an error, in the order of the steps, or null. */
export function stepToFix(values = {}) {
  for (const step of STEPS) {
    if (stepErrors(step.id, values).length > 0) return step.id;
  }
  return null;
}
