/** The rules of the job application. Each field lists its rules in the order they are checked. */
import { check, email, maxLength, required, wholeNumber } from '#input-check';
import { STEPS } from '../config/steps.js';

/** The fields of each step, with the label, the input type and the rules of each field. */
export const FIELDS = {
  about: [
    {
      field: 'fullName',
      label: 'Full name',
      inputType: 'text',
      rules: [required('Enter your full name')],
    },
    {
      field: 'email',
      label: 'Email address',
      inputType: 'email',
      rules: [
        required('Enter your email address'),
        email('Enter an email address in the correct format, like name@example.com'),
      ],
    },
  ],
  experience: [
    {
      field: 'years',
      label: 'Years of experience',
      inputType: 'text',
      inputMode: 'numeric',
      rules: [
        required('Enter your years of experience'),
        wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most'),
      ],
    },
  ],
  message: [
    {
      field: 'note',
      label: 'Why do you want this role?',
      multiline: true,
      rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
    },
  ],
};

/** Returns the errors of one step as a list of `{ field, message }`. */
export function stepErrors(stepId, values) {
  const entries = values ?? {};
  const errors = [];
  for (const { field, rules } of FIELDS[stepId] ?? []) {
    const message = check(entries[field], rules);
    if (message !== null) errors.push({ field, message });
  }
  return errors;
}

/** Returns the id of the first step that has an error, or null. */
export function stepToFix(values) {
  for (const { id } of STEPS) {
    if (stepErrors(id, values).length > 0) return id;
  }
  return null;
}
