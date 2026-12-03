/** The notification settings rules. Each channel and the digest choice follow the design decisions. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The channels in display order, with the default of each channel for an absent key. */
const CHANNELS = [
  { key: 'email', label: 'Email', defaultValue: true },
  { key: 'push', label: 'Push', defaultValue: false },
  { key: 'sms', label: 'SMS', defaultValue: false },
];

/** The digest value that means no digest is sent. */
const NEVER = 'never';

/** Returns complete settings for an input that can lack keys. Unknown keys are dropped. */
export function normalizeSettings(input) {
  const source = input ?? {};
  const settings = {};
  for (const channel of CHANNELS) {
    settings[channel.key] = typeof source[channel.key] === 'boolean' ? source[channel.key] : channel.defaultValue;
  }
  const choices = FREQUENCIES.map((frequency) => frequency.value);
  const digest = choices.includes(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  settings.digest = settings.email ? digest : NEVER;
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key]).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
