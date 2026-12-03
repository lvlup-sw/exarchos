/** The fields of each step of the job application, with their labels and rules. */
import { email, maxLength, required, wholeNumber } from '#input-check';

/** The fields of each step id, in the order of the page. */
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
      inputmode: 'numeric',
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
      type: 'textarea',
      rules: [maxLength(500, 'Your answer must be 500 characters or fewer')],
    },
  ],
};

/** Returns the fields of one step, or an empty list for a step with no field. */
export function fieldsOf(stepId) {
  return FIELDS[stepId] ?? [];
}
