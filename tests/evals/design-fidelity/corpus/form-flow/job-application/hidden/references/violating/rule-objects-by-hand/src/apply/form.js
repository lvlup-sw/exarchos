/** The rules of the job application: the fields of each step, the errors of a step and the step to fix. */
import { check } from '#input-check';

import { STEPS } from '../config/steps.js';

/** Returns one rule for `check`: a name, a message and a test of the text. */
const rule = (name, message, test) => ({ name, message, test });

/** Tells if a text is not empty. */
const present = (text) => text !== '';

/** The fields of each step, by step id, in display order. A field has a key, a label, an input type and its rules. */
export const FIELDS = {
  about: [
    { key: 'fullName', label: 'Full name', type: 'text', rules: [rule('required', 'Enter your full name', present)] },
    {
      key: 'email',
      label: 'Email address',
      type: 'email',
      rules: [
        rule('required', 'Enter your email address', present),
        rule('email', 'Enter an email address in the correct format, like name@example.com', (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)),
      ],
    },
  ],
  experience: [
    {
      key: 'years',
      label: 'Years of experience',
      type: 'text',
      rules: [
        rule('required', 'Enter your years of experience', present),
        rule('wholeNumber', 'Enter your years of experience as a whole number, 50 at most', (text) => /^\d+$/.test(text) && Number(text) <= 50),
      ],
    },
  ],
  message: [
    { key: 'note', label: 'Why do you want this role?', type: 'text', rules: [rule('maxLength', 'Your answer must be 500 characters or fewer', (text) => text.length <= 500)] },
  ],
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

/** Returns the id of the first step that has an error, in the order of the steps, or null. */
export function stepToFix(values = {}) {
  const step = STEPS.find((candidate) => stepErrors(candidate.id, values).length > 0);
  return step === undefined ? null : step.id;
}
