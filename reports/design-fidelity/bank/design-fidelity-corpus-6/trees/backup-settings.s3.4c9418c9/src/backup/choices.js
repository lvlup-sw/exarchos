/** The choices of the three list settings. Each entry holds the stored value and the label. */

/** The places that can hold a backup. */
export const DESTINATIONS = [
  { value: 'local', label: 'This computer' },
  { value: 'nas', label: 'Network storage' },
  { value: 'drive', label: 'Team drive' },
  { value: 'vault', label: 'Cloud vault' },
];

/** How often a backup runs. */
export const FREQUENCIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

/** How many backups the destination keeps. */
export const COPY_COUNTS = [
  { value: 5, label: '5 copies' },
  { value: 10, label: '10 copies' },
  { value: 30, label: '30 copies' },
];
