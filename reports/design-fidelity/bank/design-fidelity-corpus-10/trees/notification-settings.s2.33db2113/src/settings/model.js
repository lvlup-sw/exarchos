/** The notification settings rules. Each function reads the channel and digest rules of the shop. */

import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The notification channels in display order, each with its label and its default state. */
export const CHANNELS = [
  { key: 'email', label: 'Email', defaultOn: true },
  { key: 'push', label: 'Push', defaultOn: false },
  { key: 'sms', label: 'SMS', defaultOn: false },
];

/** The digest value that means no digest. It is used when Email is off. */
const NEVER = 'never';

/** Returns complete settings for an input that can lack keys, hold other keys or hold invalid values. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    settings[channel.key] = typeof source[channel.key] === 'boolean' ? source[channel.key] : channel.defaultOn;
  }
  const choices = FREQUENCIES.map((frequency) => frequency.value);
  const requested = choices.includes(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  settings.digest = settings.email ? requested : NEVER;
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
