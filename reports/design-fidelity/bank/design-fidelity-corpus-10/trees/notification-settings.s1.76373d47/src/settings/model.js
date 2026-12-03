/** The notification settings rules. */
import { FREQUENCIES, DEFAULT_FREQUENCY } from '../config/frequencies.js';

/** Each channel, in display order, with its default state. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', fallback: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', fallback: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', fallback: false },
];

/** Returns complete settings for an input that can lack keys. Unknown keys are dropped. The digest is never while email is off. */
export function normalizeSettings(input) {
  const source = input && typeof input === 'object' ? input : {};
  const result = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    result[channel.key] = typeof value === 'boolean' ? value : channel.fallback;
  }
  const valid = FREQUENCIES.some((choice) => choice.value === source.digest);
  result.digest = result.email ? (valid ? source.digest : DEFAULT_FREQUENCY) : 'never';
  return result;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
