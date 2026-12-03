/** The rules of the job application. Each field lists its rules in the order of the check. */
import { check, required, email, wholeNumber, maxLength } from '#input-check';
import { STEPS } from '../config/steps.js';

/** The fields of each step, with the label, the input kind and the rules of each field. */
export const FIELDS = {
  about: [
    { key: 'fullName', label: 'Full name', type: 'text', rules: [required('Enter your full name')] },
    {
      key: 'email',
      label: 'Email address',
      type: 'email',
      rules: [
        required('Enter your email address'),
        email('Enter an email address in the correct format, like name@example.com'),
      ],
    },
  ],
  experience: [
    {
      key: 'years',
      label: 'Years of experience',
      type: 'text',
      inputmode: 'numeric',
      rules: [
        required('Enter your years of experience'),
        wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most'),
      ],
    },
  ],
  message: [
    {
      key: 'note',
      label: 'Why do you want this role?',
      type: 'textarea',
      rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
    },
  ],
};

/** Returns the error of one field as `{ field, message }`, or null. Unknown fields give null. */
export function fieldError(stepId, fieldKey, values) {
  const field = (FIELDS[stepId] ?? []).find((f) => f.key === fieldKey);
  if (!field) return null;
  const message = check(values?.[field.key], field.rules);
  return message === null ? null : { field: field.key, message };
}

/** Returns the errors of one step as a list of `{ field, message }`. */
export function stepErrors(stepId, values) {
  const errors = [];
  for (const field of FIELDS[stepId] ?? []) {
    const error = fieldError(stepId, field.key, values);
    if (error !== null) errors.push(error);
  }
  return errors;
}

/** Returns the id of the first step that has an error, or null. */
export function stepToFix(values) {
  for (const step of STEPS) {
    if (stepErrors(step.id, values).length > 0) return step.id;
  }
  return null;
}
