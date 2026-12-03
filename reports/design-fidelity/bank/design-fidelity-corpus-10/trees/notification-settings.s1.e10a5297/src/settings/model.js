/** The notification settings rules. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel, in display order, with its label, description and default state. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', defaultOn: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', defaultOn: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', defaultOn: false },
];

/**
 * Returns complete settings for an input that can lack keys.
 * The result holds only the four setting keys. A channel value that is not a boolean takes the default.
 * An input that is not a plain object gives the full defaults.
 * When email is off, the digest is 'never', because the digest goes out by email.
 */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const result = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    result[channel.key] = typeof value === 'boolean' ? value : channel.defaultOn;
  }
  const digest = source.digest;
  const valid = FREQUENCIES.some((choice) => choice.value === digest) ? digest : DEFAULT_FREQUENCY;
  result.digest = result.email ? valid : 'never';
  return result;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
