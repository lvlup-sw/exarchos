/** The notification settings rules: complete settings from stored data, and the summary line. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel, in display order, with its default state, label and description. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', defaultOn: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', defaultOn: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', defaultOn: false },
];

/** The digest value when email is off. */
const DIGEST_OFF = 'never';

/** Returns complete settings for an input that can lack keys or hold old keys. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    settings[channel.key] = typeof value === 'boolean' ? value : channel.defaultOn;
  }
  const isChoice = FREQUENCIES.some((frequency) => frequency.value === source.digest);
  settings.digest = isChoice ? source.digest : DEFAULT_FREQUENCY;
  if (!settings.email) {
    settings.digest = DIGEST_OFF;
  }
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
