/** The rules of the job application. */
import { check, required, email, wholeNumber, maxLength } from '#input-check';
import { STEPS } from '../config/steps.js';

/** Wraps a rule so that a text with a minus sign fails it, which also fails minus zero. */
function noMinusSign(rule) {
  return { ...rule, test: (text) => !text.startsWith('-') && rule.test(text) };
}

/** The fields of each step, in order, with the rules of each field. */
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
      rules: [
        required('Enter your years of experience'),
        noMinusSign(wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most')),
      ],
    },
  ],
  message: [
    {
      key: 'note',
      label: 'Why do you want this role?',
      type: 'text',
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
  for (const step of STEPS) {
    if (stepErrors(step.id, values).length > 0) return step.id;
  }
  return null;
}
