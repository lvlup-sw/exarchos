/** The rules of the job application. Each field lists its step, its label, its input and its rules in order. */
import { STEPS } from '../config/steps.js';
import { check, email, maxLength, required, wholeNumber } from '#input-check';

/** The fields of the application in the order of the form. */
export const FIELDS = [
  {
    step: 'about',
    key: 'fullName',
    label: 'Full name',
    input: 'text',
    rules: [required('Enter your full name')],
  },
  {
    step: 'about',
    key: 'email',
    label: 'Email address',
    input: 'email',
    rules: [
      required('Enter your email address'),
      email('Enter an email address in the correct format, like name@example.com'),
    ],
  },
  {
    step: 'experience',
    key: 'years',
    label: 'Years of experience',
    input: 'text',
    rules: [
      required('Enter your years of experience'),
      wholeNumber({ min: 0, max: 50 }, 'Enter your years of experience as a whole number, 50 at most'),
    ],
  },
  {
    step: 'message',
    key: 'note',
    label: 'Why do you want this role?',
    input: 'textarea',
    rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
  },
];

/** Returns the errors of one step as a list of `{ field, message }`, in the order of the table. */
export function stepErrors(stepId, values = {}) {
  const current = values ?? {};
  return FIELDS.filter((field) => field.step === stepId).flatMap((field) => {
    const message = check(current[field.key], field.rules);
    return message === null ? [] : [{ field: field.key, message }];
  });
}

/** Returns the id of the first step that has an error, or null. */
export function stepToFix(values) {
  const step = STEPS.find(({ id }) => stepErrors(id, values).length > 0);
  return step ? step.id : null;
}
