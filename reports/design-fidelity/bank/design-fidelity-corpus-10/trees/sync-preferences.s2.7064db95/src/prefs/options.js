/** The choices of the two list preferences. Each entry holds the stored value and the label. */

/** The sync intervals, in minutes. */
export const SYNC_INTERVALS = [
  { value: 15, label: '15 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 60, label: '1 hour' },
];

/** What the app does when two devices changed the same note. */
export const CONFLICT_POLICIES = [
  { value: 'ask', label: 'Ask me' },
  { value: 'newest', label: 'Keep the newest edit' },
  { value: 'local', label: 'Keep the edit of this device' },
];
