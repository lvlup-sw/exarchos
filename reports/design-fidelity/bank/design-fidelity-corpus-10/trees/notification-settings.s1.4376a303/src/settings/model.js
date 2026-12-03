/** The notification settings rules. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel, in display order, with its label, description and default. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', defaultOn: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', defaultOn: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', defaultOn: false },
];

/**
 * Returns complete settings for an input that can lack keys.
 * The result holds only the four setting keys. A channel value that is not a boolean takes its default.
 * An input that is not a plain object gives the defaults. With email off, the digest is 'never'.
 */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    settings[channel.key] = typeof value === 'boolean' ? value : channel.defaultOn;
  }
  const isChoice = FREQUENCIES.some((choice) => choice.value === source.digest);
  settings.digest = isChoice ? source.digest : DEFAULT_FREQUENCY;
  if (!settings.email) {
    settings.digest = 'never';
  }
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
