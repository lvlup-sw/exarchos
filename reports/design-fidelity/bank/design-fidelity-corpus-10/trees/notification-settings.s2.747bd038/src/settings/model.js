/** The notification settings rules. */

import { FREQUENCIES, DEFAULT_FREQUENCY } from '../config/frequencies.js';

/** The channels in display order, with their labels and defaults. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', defaultValue: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', defaultValue: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', defaultValue: false },
];

/** Returns complete settings for an input that can lack keys. The digest is never when email is off. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    settings[channel.key] = typeof value === 'boolean' ? value : channel.defaultValue;
  }
  const valid = FREQUENCIES.some((choice) => choice.value === source.digest);
  settings.digest = valid ? source.digest : DEFAULT_FREQUENCY;
  if (!settings.email) settings.digest = 'never';
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter((channel) => settings[channel.key]).map((channel) => channel.label);
  return labels.length === 0 ? 'All notifications are off' : `On: ${labels.join(', ')}`;
}
