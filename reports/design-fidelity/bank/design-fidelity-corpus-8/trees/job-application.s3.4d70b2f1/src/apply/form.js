/** The rules of the job application. Each field names its step, its label and its rules from the input-check package. */
import { check, required, email, wholeNumber, maxLength } from '#input-check';
import { STEPS } from '../config/steps.js';

/** Each field of the form in the order of the brief, with its step, its input type and its rules in order. */
export const FIELDS = [
  { step: 'about', key: 'fullName', label: 'Full name', type: 'text', rules: () => [required('Enter your full name')] },
  {
    step: 'about',
    key: 'email',
    label: 'Email address',
    type: 'email',
    rules: () => [required('Enter your email address'), email('Enter an email address in the correct format, like name@example.com')],
  },
  {
    step: 'experience',
    key: 'years',
    label: 'Years of experience',
    type: 'text',
    inputmode: 'numeric',
    rules: () => [
      required('Enter your years of experience'),
      wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most'),
    ],
  },
  { step: 'message', key: 'note', label: 'Why do you want this role?', type: 'text', rules: () => [maxLength(500, 'Your answer must be 500 characters or fewer')] },
];

/** Returns the fields of one step in the order of the brief. A step with no field gives an empty list. */
export function stepFields(stepId) {
  return FIELDS.filter((field) => field.step === stepId);
}

/** Returns the errors of one step as a list of `{ field, message }`. */
export function stepErrors(stepId, values = {}) {
  const errors = [];
  for (const field of stepFields(stepId)) {
    const message = check(values?.[field.key], field.rules());
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** Returns the id of the first step, in the order of STEPS, that has an error, or null. */
export function stepToFix(values = {}) {
  const step = STEPS.find(({ id }) => stepErrors(id, values).length > 0);
  return step ? step.id : null;
}
