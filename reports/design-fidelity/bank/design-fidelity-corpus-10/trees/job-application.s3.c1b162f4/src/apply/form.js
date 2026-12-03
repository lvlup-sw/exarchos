/** The rules of the job application. Each field lists its rules in the order they are checked. */
import { check, email, maxLength, required, wholeNumber } from '#input-check';
import { STEPS } from '../config/steps.js';

/** The fields of each step, with their key, their label and their rules. */
export const FIELDS = {
  about: [
    {
      key: 'fullName',
      label: 'Full name',
      rules: [required('Enter your full name')],
    },
    {
      key: 'email',
      label: 'Email address',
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
      rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
    },
  ],
};

/** Returns the fields of one step, or throws when the step is unknown. */
export function fieldsOf(stepId) {
  const fields = FIELDS[stepId];
  if (fields === undefined) throw new Error(`Unknown step: ${stepId}`);
  return fields;
}

/** Returns the errors of one step as a list of `{ field, message }`. */
export function stepErrors(stepId, values) {
  const errors = [];
  for (const field of fieldsOf(stepId)) {
    const message = check(values[field.key], field.rules);
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** Returns the id of the first step with an error, in the order of STEPS, or null. */
export function stepToFix(values) {
  for (const step of STEPS) {
    if (stepErrors(step.id, values).length > 0) return step.id;
  }
  return null;
}
