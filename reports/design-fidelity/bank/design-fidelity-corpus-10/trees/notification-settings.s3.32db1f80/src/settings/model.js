/** The notification settings rules: the complete settings, and the summary line that describes them. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';
import { CHANNELS } from './channels.js';

/** The digest values that a person can choose. */
const DIGEST_VALUES = FREQUENCIES.map((frequency) => frequency.value);

/** Returns complete settings for an input that can lack keys. Only real booleans are kept, legacy keys are dropped, and an email that is off forces the digest to never. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    settings[channel.key] = typeof value === 'boolean' ? value : channel.defaultOn;
  }
  const digest = DIGEST_VALUES.includes(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  return {
    email: settings.email,
    push: settings.push,
    sms: settings.sms,
    digest: settings.email ? digest : 'never',
  };
}

/** Returns the summary line of complete settings: the channels that are on, or a message that all are off. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
