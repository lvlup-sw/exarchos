/** The notification settings rules. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The channels in display order, with the label and the default of each. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', defaultOn: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', defaultOn: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', defaultOn: false },
];

/** Returns complete settings for an input that can lack keys. Unknown keys are dropped. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const { key, defaultOn } of CHANNELS) {
    settings[key] = typeof source[key] === 'boolean' ? source[key] : defaultOn;
  }
  const known = FREQUENCIES.some((choice) => choice.value === source.digest);
  settings.digest = known ? source.digest : DEFAULT_FREQUENCY;
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter(({ key }) => settings[key]).map(({ label }) => label);
  return labels.length > 0 ? `On: ${labels.join(', ')}` : 'All notifications are off';
}
