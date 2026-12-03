/** The steps of the sign-up wizard, in order. Each field has a key, a label, an input type and its rules. */
export const STEPS = [
  {
    id: 'account',
    label: 'Account',
    fields: [
      { key: 'email', label: 'Email address', type: 'email', rules: ['required', 'email'] },
      { key: 'password', label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
    ],
  },
  {
    id: 'profile',
    label: 'Profile',
    fields: [
      { key: 'displayName', label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] },
    ],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    fields: [
      { key: 'workspaceName', label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] },
    ],
  },
];
