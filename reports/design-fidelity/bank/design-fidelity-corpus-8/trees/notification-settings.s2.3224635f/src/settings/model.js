/** The notification settings rules: the channels, the complete settings and the summary line. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel in display order, with its label, its description and its default state. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', enabled: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', enabled: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', enabled: false },
];

/** The digest choice when email is off. The digest goes out by email. */
const DIGEST_WITHOUT_EMAIL = 'never';

/** The summary line when no channel is on. */
const SUMMARY_ALL_OFF = 'All notifications are off';

/** Returns the stored data as an object. Stored data that is not an object holds no settings. */
function readStored(input) {
  return input !== null && typeof input === 'object' ? input : {};
}

/** Returns true when the value is one of the digest choices. */
function isFrequency(value) {
  return FREQUENCIES.some((frequency) => frequency.value === value);
}

/**
 * Returns complete settings for an input that can lack keys.
 * A channel that is not a boolean takes its default. A digest that is not a choice takes the default choice.
 * The result holds the three channels and the digest only, so old stored keys do not continue.
 */
export function normalizeSettings(input) {
  const stored = readStored(input);
  const settings = {};
  for (const channel of CHANNELS) {
    const value = Object.hasOwn(stored, channel.key) ? stored[channel.key] : undefined;
    settings[channel.key] = typeof value === 'boolean' ? value : channel.enabled;
  }
  const digest = Object.hasOwn(stored, 'digest') && isFrequency(stored.digest) ? stored.digest : DEFAULT_FREQUENCY;
  settings.digest = settings.email ? digest : DIGEST_WITHOUT_EMAIL;
  return settings;
}

/** Returns the summary line of complete settings: the labels of the channels that are on, in display order. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return labels.length > 0 ? `On: ${labels.join(', ')}` : SUMMARY_ALL_OFF;
}
