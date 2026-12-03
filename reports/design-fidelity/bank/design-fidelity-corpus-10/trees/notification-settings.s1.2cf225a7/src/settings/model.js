/** The notification settings rules. */
import { FREQUENCIES, DEFAULT_FREQUENCY } from '../config/frequencies.js';

/** The channels in display order, with the label, the description and the default state. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', fallback: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', fallback: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', fallback: false },
];

/** Returns complete settings with the four setting keys only. The digest is never when email is off. */
export function normalizeSettings(input) {
  const source = input && typeof input === 'object' ? input : {};
  const result = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    result[channel.key] = typeof value === 'boolean' ? value : channel.fallback;
  }
  const known = FREQUENCIES.some((choice) => choice.value === source.digest);
  result.digest = known ? source.digest : DEFAULT_FREQUENCY;
  if (!result.email) result.digest = 'never';
  return result;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter((channel) => settings[channel.key]).map((channel) => channel.label);
  return labels.length === 0 ? 'All notifications are off' : `On: ${labels.join(', ')}`;
}
