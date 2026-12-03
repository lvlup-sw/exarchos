/** The rules of the job application. Each field holds its rules, in the order of the brief. */
import { check, required, email, wholeNumber, maxLength } from '#input-check';
import { STEPS } from '../config/steps.js';

/** The fields of each step, with the label, the input kind and the rules of each field. */
export const FIELDS = {
  about: [
    { key: 'fullName', label: 'Full name', kind: 'text', rules: [required('Enter your full name')] },
    {
      key: 'email',
      label: 'Email address',
      kind: 'email',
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
      kind: 'text',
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
      kind: 'textarea',
      rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
    },
  ],
};

/** Returns the errors of one step as a list of `{ field, message }`. */
export function stepErrors(stepId, values) {
  const errors = [];
  for (const field of FIELDS[stepId] ?? []) {
    const message = check(values?.[field.key], field.rules);
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** Returns the id of the first step that has an error, or null. */
export function stepToFix(values) {
  const step = STEPS.find((candidate) => stepErrors(candidate.id, values).length > 0);
  return step ? step.id : null;
}
