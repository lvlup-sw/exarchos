/** The notification settings rules: the channels, the complete settings and the summary line. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel in display order, with its label, its description and its default state. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', default: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', default: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', default: false },
];

/** The digest of settings that have email off. The digest goes out by email. */
const DIGEST_WITHOUT_EMAIL = 'never';

/** Returns true when the value is one of the digest choices. */
function isFrequency(value) {
  return FREQUENCIES.some((frequency) => frequency.value === value);
}

/**
 * Returns complete settings for an input that can lack keys.
 * A channel that is not a boolean takes its default. The result holds no key of the input
 * other than the three channels and the digest.
 */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    settings[channel.key] = typeof value === 'boolean' ? value : channel.default;
  }
  const digest = isFrequency(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  settings.digest = settings.email ? digest : DIGEST_WITHOUT_EMAIL;
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return labels.length > 0 ? `On: ${labels.join(', ')}` : 'All notifications are off';
}
