/** The lists of the page: the sync intervals and the conflict policies. This module takes the place of options.js. */

/** The sync intervals, in minutes, each with its label. */
export const SYNC_INTERVALS = [
  { value: 15, label: '15 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 60, label: '1 hour' },
];

/** The conflict policies, each with its label. */
export const CONFLICT_POLICIES = [
  { value: 'ask', label: 'Ask me' },
  { value: 'newest', label: 'Keep the newest edit' },
  { value: 'local', label: 'Keep the edit of this device' },
];
