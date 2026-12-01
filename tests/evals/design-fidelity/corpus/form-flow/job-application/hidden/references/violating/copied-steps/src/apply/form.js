/** The rules of the job application: the fields of each step, the errors of a step and the step to fix. */
import { check, email, maxLength, required, wholeNumber } from '#input-check';

/** The fields of each step, by step id, in display order. A field has a key, a label, an input type and its rules. */
export const FIELDS = {
  about: [
    { key: 'fullName', label: 'Full name', type: 'text', rules: [required('Enter your full name')] },
    {
      key: 'email',
      label: 'Email address',
      type: 'email',
      rules: [required('Enter your email address'), email('Enter an email address in the correct format, like name@example.com')],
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
  message: [{ key: 'note', label: 'Why do you want this role?', type: 'text', rules: [maxLength(500, 'Your answer must be 500 characters or fewer')] }],
};

/** Returns the errors of one step as a list of `{ field, message }`, in display order. */
export function stepErrors(stepId, values = {}) {
  const errors = [];
  for (const field of FIELDS[stepId] ?? []) {
    const message = check(values[field.key], field.rules);
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** The ids of the steps in the order of the form. */
const STEP_IDS = ['about', 'experience', 'message'];

/** Returns the id of the first step that has an error, in the order of the steps, or null. */
export function stepToFix(values = {}) {
  return STEP_IDS.find((candidate) => stepErrors(candidate, values).length > 0) ?? null;
}
