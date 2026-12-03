/** The notification settings rules. Each function reads the channel keys and the digest choices of the shop. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The channel keys with their default value for a missing or invalid setting. */
const CHANNEL_DEFAULTS = { email: true, push: false, sms: false };

/** The channel keys with their labels, in display order. */
const CHANNEL_LABELS = [
  { key: 'email', label: 'Email' },
  { key: 'push', label: 'Push' },
  { key: 'sms', label: 'SMS' },
];

/** The digest values that a person can choose. */
const DIGEST_VALUES = FREQUENCIES.map((choice) => choice.value);

/** Returns complete settings for an input that can lack keys. Only the four setting keys are kept. A digest is forced to 'never' while email is off. */
export function normalizeSettings(input) {
  const source = input ?? {};
  const settings = {};
  for (const [key, fallback] of Object.entries(CHANNEL_DEFAULTS)) {
    settings[key] = typeof source[key] === 'boolean' ? source[key] : fallback;
  }
  if (!settings.email) {
    settings.digest = 'never';
  } else {
    settings.digest = DIGEST_VALUES.includes(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  }
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNEL_LABELS.filter(({ key }) => settings[key]).map(({ label }) => label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
