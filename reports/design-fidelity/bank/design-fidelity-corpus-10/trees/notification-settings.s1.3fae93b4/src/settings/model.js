/** The notification settings rules. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The channels in display order, with the default state of each. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', fallback: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', fallback: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', fallback: false },
];

/** Returns complete settings with the four known keys. Other keys are dropped. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const { key, fallback } of CHANNELS) {
    settings[key] = typeof source[key] === 'boolean' ? source[key] : fallback;
  }
  const known = FREQUENCIES.some((choice) => choice.value === source.digest);
  settings.digest = known ? source.digest : DEFAULT_FREQUENCY;
  if (!settings.email) settings.digest = 'never';
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter(({ key }) => settings[key]).map(({ label }) => label);
  return labels.length > 0 ? `On: ${labels.join(', ')}` : 'All notifications are off';
}
