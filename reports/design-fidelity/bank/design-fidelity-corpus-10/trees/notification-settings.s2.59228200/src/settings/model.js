/** The notification settings rules. Each function works on the settings of one account. */

import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The default state of each channel, used when the input lacks it. */
const CHANNEL_DEFAULTS = { email: true, push: false, sms: false };

/** The label of each channel, in the order of the summary line. */
const CHANNEL_LABELS = [
  ['email', 'Email'],
  ['push', 'Push'],
  ['sms', 'SMS'],
];

/** Returns complete settings for an input that can lack keys or hold keys of older versions. */
export function normalizeSettings(input) {
  const source = input ?? {};
  const settings = {};
  for (const [key, fallback] of Object.entries(CHANNEL_DEFAULTS)) {
    settings[key] = typeof source[key] === 'boolean' ? source[key] : fallback;
  }
  const digests = FREQUENCIES.map((option) => option.value);
  settings.digest = digests.includes(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const active = CHANNEL_LABELS.filter(([key]) => settings[key]).map(([, label]) => label);
  if (active.length === 0) {
    return 'All notifications are off';
  }
  return `On: ${active.join(', ')}`;
}
