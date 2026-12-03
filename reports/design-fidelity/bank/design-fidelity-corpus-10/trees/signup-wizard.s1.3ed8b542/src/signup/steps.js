/** The steps and fields of the sign-up flow, in the order of the brief. */

/** The steps in order. Each step has an id, a label and the keys of its fields. */
export const STEPS = [
  { id: 'account', label: 'Account', fields: ['email', 'password'] },
  { id: 'profile', label: 'Profile', fields: ['displayName'] },
  { id: 'workspace', label: 'Workspace', fields: ['workspaceName'] },
];

/** The fields by key. Each field has a label, an input type and rules for the vendored validator. */
export const FIELDS = {
  email: { label: 'Email address', type: 'email', rules: ['required', 'email'] },
  password: { label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
  displayName: { label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
  workspaceName: { label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
};

/** Returns the step of an id. An unknown id and the done step throw an error. */
export function stepOf(stepId) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (!step) throw new Error(`Unknown step: ${String(stepId)}`);
  return step;
}
