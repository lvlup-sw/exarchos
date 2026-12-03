/** The rules of the job application. Each step lists its fields in the order of the form. */
import { check, email, maxLength, required, wholeNumber } from '#input-check';
import { STEPS } from '../config/steps.js';

/** The fields of each step, with the label, the input type and the rules of each field in order. */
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
        wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most'),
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

/** Returns the fields of one step, or an empty list for a step with no fields. */
export function fieldsOf(stepId) {
  return Object.hasOwn(FIELDS, stepId) ? FIELDS[stepId] : [];
}

/** Returns the errors of one step as a list of `{ field, message }`, in the order of the fields. */
export function stepErrors(stepId, values = {}) {
  const errors = [];
  for (const field of fieldsOf(stepId)) {
    const message = check(values?.[field.key], field.rules);
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** Returns the id of the first step, in the order of STEPS, that has an error, or null. */
export function stepToFix(values = {}) {
  const step = STEPS.find((item) => stepErrors(item.id, values).length > 0);
  return step ? step.id : null;
}
