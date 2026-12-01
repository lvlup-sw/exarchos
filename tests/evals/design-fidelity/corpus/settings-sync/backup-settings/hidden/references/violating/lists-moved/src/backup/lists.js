/** The lists of the page: the destinations, the frequencies and the copy counts. This module takes the place of choices.js. */

/** The destinations of a backup, each with its label. */
export const DESTINATIONS = [
  { value: 'local', label: 'This computer' },
  { value: 'nas', label: 'Network storage' },
  { value: 'drive', label: 'Team drive' },
  { value: 'vault', label: 'Cloud vault' },
];

/** The frequencies of a backup, each with its label. */
export const FREQUENCIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

/** The counts of copies that a destination keeps, each with its label. */
export const COPY_COUNTS = [
  { value: 5, label: '5 copies' },
  { value: 10, label: '10 copies' },
  { value: 30, label: '30 copies' },
];
