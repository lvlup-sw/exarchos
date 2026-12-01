/** The rules of the job application: the fields of each step, the errors of a step and the step to fix. */
import { STEPS } from '../config/steps.js';

/** Returns a rule that an empty text fails. */
function required(message) {
  return { name: 'required', message, test: (text) => text !== '' };
}

/** Returns a rule that a text with no `@` part and no domain part fails. */
function email(message) {
  return { name: 'email', message, test: (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) };
}

/** Returns a rule that takes only a whole number inside the two limits. */
function wholeNumber({ min, max }, message) {
  return { name: 'wholeNumber', message, test: (text) => /^-?\d+$/.test(text) && Number(text) >= min && Number(text) <= max };
}

/** Returns a rule that a text over the limit fails. */
function maxLength(limit, message) {
  return { name: 'maxLength', message, test: (text) => text.length <= limit };
}

/** Returns the message of the first rule that a value fails, or null. Only a required rule reads an empty text. */
function check(value, rules) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  const failed = rules.find((rule) => (text !== '' || rule.name === 'required') && !rule.test(text));
  return failed === undefined ? null : failed.message;
}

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

/** Returns the id of the first step that has an error, in the order of the steps, or null. */
export function stepToFix(values = {}) {
  const step = STEPS.find((candidate) => stepErrors(candidate.id, values).length > 0);
  return step === undefined ? null : step.id;
}
