/**
 * The rules of the job application. Each field names its step, its label and its rules.
 * The rules come from the input checker package. The steps come from the step list of the product.
 */
import { check, email, maxLength, required, wholeNumber } from '#input-check';

import { STEPS } from '../config/steps.js';

/** The smallest and the largest number of years that the form accepts. The two ends pass. */
const YEARS_RANGE = { min: 0, max: 50 };

/** The largest number of characters of the optional answer. */
const NOTE_LIMIT = 500;

/** Each field in the order of the form, with its step, its key, its label, its input type and its rules. */
export const FIELDS = [
  {
    step: 'about',
    key: 'fullName',
    label: 'Full name',
    type: 'text',
    rules: [required('Enter your full name')],
  },
  {
    step: 'about',
    key: 'email',
    label: 'Email address',
    type: 'email',
    rules: [
      required('Enter your email address'),
      email('Enter an email address in the correct format, like name@example.com'),
    ],
  },
  {
    step: 'experience',
    key: 'years',
    label: 'Years of experience',
    type: 'text',
    inputMode: 'numeric',
    rules: [
      required('Enter your years of experience'),
      wholeNumber(YEARS_RANGE, `Enter your years of experience as a whole number, ${YEARS_RANGE.max} at most`),
    ],
  },
  {
    step: 'message',
    key: 'note',
    label: 'Why do you want this role?',
    type: 'text',
    rules: [maxLength(NOTE_LIMIT, `Your answer must be ${NOTE_LIMIT} characters or fewer`)],
  },
];

/** Returns the fields of one step in the order of the form. A step with no field gives an empty list. */
export function stepFields(stepId) {
  return FIELDS.filter((field) => field.step === stepId);
}

/** Returns the errors of one step as a list of `{ field, message }`. A field gives the message of its first rule that fails. */
export function stepErrors(stepId, values) {
  const answers = values ?? {};
  const errors = [];
  for (const field of stepFields(stepId)) {
    const message = check(answers[field.key], field.rules);
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** Returns the id of the first step, in the order of the step list, that has an error, or null. */
export function stepToFix(values) {
  const step = STEPS.find(({ id }) => stepErrors(id, values).length > 0);
  return step === undefined ? null : step.id;
}
