/** The notification settings rules. */
import { FREQUENCIES, DEFAULT_FREQUENCY } from '../config/frequencies.js';

/** The channels in display order, with the label and the description of each. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', fallback: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', fallback: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', fallback: false },
];

/** Returns complete settings for an input that can lack keys. Only the four setting keys stay. */
export function normalizeSettings(input) {
  const source = input && typeof input === 'object' ? input : {};
  const result = {};
  for (const { key, fallback } of CHANNELS) {
    result[key] = typeof source[key] === 'boolean' ? source[key] : fallback;
  }
  const valid = FREQUENCIES.some((choice) => choice.value === source.digest);
  result.digest = valid ? source.digest : DEFAULT_FREQUENCY;
  if (!result.email) result.digest = 'never';
  return result;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter(({ key }) => settings[key]).map(({ label }) => label);
  return on.length ? `On: ${on.join(', ')}` : 'All notifications are off';
}
