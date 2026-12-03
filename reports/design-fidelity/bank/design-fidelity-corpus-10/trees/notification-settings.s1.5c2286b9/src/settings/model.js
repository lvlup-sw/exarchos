/** The notification settings rules. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The channels in display order, with their labels, descriptions and defaults. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', defaultOn: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', defaultOn: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', defaultOn: false },
];

/** The digest values a person can choose. */
const DIGEST_VALUES = FREQUENCIES.map((frequency) => frequency.value);

/** Returns complete settings for an input that can lack keys. Keys that are not settings are dropped. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    const stored = source[channel.key];
    settings[channel.key] = typeof stored === 'boolean' ? stored : channel.defaultOn;
  }
  settings.digest = DIGEST_VALUES.includes(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter((channel) => settings[channel.key]).map((channel) => channel.label);
  return labels.length === 0 ? 'All notifications are off' : `On: ${labels.join(', ')}`;
}
