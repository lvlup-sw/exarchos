/** The steps and the fields of the sign-up wizard, in order. */

/** The fields by key. A rule is a name, or a list of a name and one option. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** The steps in order. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** Returns the step with one id. An unknown id throws an error. */
export function stepOf(stepId) {
  const step = STEPS.find((entry) => entry.id === stepId);
  if (!step) throw new Error(`Unknown step id: ${String(stepId)}`);
  return step;
}
