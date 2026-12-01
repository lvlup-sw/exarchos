/** The notification settings rules. The view reads the channel list and the summary line from here. */

import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel, in display order, with its default state. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', enabled: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', enabled: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', enabled: false },
];

/** The digest of an account that gets no email. */
const NO_DIGEST = 'never';

/** Returns the stored state of one channel. A value that is not a boolean counts as absent. */
function channelState(source, channel) {
  const stored = Object.hasOwn(source, channel.key) ? source[channel.key] : undefined;
  return typeof stored === 'boolean' ? stored : channel.enabled;
}

/** Returns the stored digest when it is a digest choice, and the default choice when it is not. */
function digestChoice(source) {
  const stored = Object.hasOwn(source, 'digest') ? source.digest : undefined;
  return FREQUENCIES.some((frequency) => frequency.value === stored) ? stored : DEFAULT_FREQUENCY;
}

/**
 * Returns complete settings for an input that can lack keys.
 * The result holds the three channels and the digest, and drops each other key.
 * The digest goes out by email, thus it is `never` when email is off.
 */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const [email, push, sms] = CHANNELS.map((channel) => channelState(source, channel));
  const digest = email ? digestChoice(source) : NO_DIGEST;
  return { email, push, sms, digest };
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const labels = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return labels.length > 0 ? `On: ${labels.join(', ')}` : 'All notifications are off';
}
