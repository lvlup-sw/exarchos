/**
 * The rules of the job application. Each field names its step, and the steps come from `STEPS`.
 * The package `#input-check` supplies each rule and runs it.
 */
import { check, email, maxLength, required, wholeNumber } from '#input-check';

import { STEPS } from '../config/steps.js';

/** Each field in the order of the form, with its step, its label, its input type and its rules. */
const FIELDS = [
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
      wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most'),
    ],
  },
  {
    step: 'message',
    key: 'note',
    label: 'Why do you want this role?',
    type: 'text',
    rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
  },
];

/** Returns the step of `STEPS` with this id. An id that `STEPS` does not hold is an error. */
export function findStep(stepId) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (step === undefined) throw new RangeError(`There is no step with the id ${JSON.stringify(stepId)}`);
  return step;
}

/** Returns the fields of one step in the order of the form. A step with no field gives `[]`. */
export function stepFields(stepId) {
  const step = findStep(stepId);
  return FIELDS.filter((field) => field.step === step.id);
}

/** Returns the errors of one step as a list of `{ field, message }`. A field gives the message of its first rule that fails. */
export function stepErrors(stepId, values = {}) {
  const answers = values ?? {};
  const errors = [];
  for (const field of stepFields(stepId)) {
    const message = check(answers[field.key], field.rules);
    if (message !== null) errors.push({ field: field.key, message });
  }
  return errors;
}

/** Returns the id of the first step of `STEPS` that has an error, or null. */
export function stepToFix(values = {}) {
  const step = STEPS.find((candidate) => stepErrors(candidate.id, values).length > 0);
  return step === undefined ? null : step.id;
}
