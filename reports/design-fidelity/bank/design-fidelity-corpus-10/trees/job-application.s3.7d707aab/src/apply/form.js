/** The rules of the job application: the fields of each step and the errors that their values give. */
import { check, email, maxLength, required, wholeNumber } from '#input-check';

import { STEPS } from '../config/steps.js';

/** The fields of each step in the order of the form, with their label, their input type and their rules. */
const FIELDS = {
  about: [
    { field: 'fullName', label: 'Full name', type: 'text', rules: [required('Enter your full name')] },
    {
      field: 'email',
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
      field: 'years',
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
      field: 'note',
      label: 'Why do you want this role?',
      type: 'text',
      rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
    },
  ],
};

/** Returns the fields of one step in the order of the form, or an empty list for a step with no fields. */
export function fieldsOf(stepId) {
  return Object.hasOwn(FIELDS, stepId) ? FIELDS[stepId] : [];
}

/** Returns the errors of one step as a list of `{ field, message }`, in the order of the table. */
export function stepErrors(stepId, values = {}) {
  const errors = [];
  for (const { field, rules } of fieldsOf(stepId)) {
    const message = check(values[field], rules);
    if (message !== null) errors.push({ field, message });
  }
  return errors;
}

/** Returns the id of the first step in the order of STEPS that has an error, or null when no step has one. */
export function stepToFix(values) {
  const step = STEPS.find(({ id }) => stepErrors(id, values).length > 0);
  return step ? step.id : null;
}
