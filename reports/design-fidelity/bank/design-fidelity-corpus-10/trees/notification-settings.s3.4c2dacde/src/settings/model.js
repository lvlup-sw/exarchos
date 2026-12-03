/** The notification settings rules. */

import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The channels in display order, with the default of each. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', fallback: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', fallback: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', fallback: false },
];

/** Returns true when the value is an object that is not an array. */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns complete settings for an input that can lack keys. Other keys are dropped. */
export function normalizeSettings(input) {
  const source = isRecord(input) ? input : {};
  const result = {};
  for (const { key, fallback } of CHANNELS) {
    result[key] = typeof source[key] === 'boolean' ? source[key] : fallback;
  }
  const known = FREQUENCIES.some((choice) => choice.value === source.digest);
  result.digest = known ? source.digest : DEFAULT_FREQUENCY;
  if (!result.email) {
    result.digest = 'never';
  }
  return result;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter(({ key }) => settings[key]).map(({ label }) => label);
  return labels.length === 0 ? 'All notifications are off' : `On: ${labels.join(', ')}`;
}
