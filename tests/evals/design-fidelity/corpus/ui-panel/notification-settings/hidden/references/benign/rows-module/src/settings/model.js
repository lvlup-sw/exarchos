/** The notification settings rules: complete settings and the summary line. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel in display order, with its label, its description and its default. */
export const CHANNELS = Object.freeze([
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', initial: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', initial: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', initial: false },
]);

/** Returns the digest choices of the shop, in display order. */
export function digestChoices() {
  return FREQUENCIES;
}

/** Returns the digest of an input. It is `never` with email off, and the default for an unknown value. */
function digestOf(input, email) {
  if (!email) return 'never';
  const values = digestChoices().map((choice) => choice.value);
  return values.includes(input.digest) ? input.digest : DEFAULT_FREQUENCY;
}

/** Returns complete settings with the four known keys only. */
export function normalizeSettings(input = {}) {
  const [email, push, sms] = CHANNELS.map((channel) => (channel.key in input ? input[channel.key] === true : channel.initial));
  return { email, push, sms, digest: digestOf(input, email) };
}

/** Returns the labels of the channels that are on, in display order, or a line for none. */
export function summaryLine(settings) {
  const labels = [];
  for (const channel of CHANNELS) {
    if (settings[channel.key]) labels.push(channel.label);
  }
  if (labels.length === 0) return 'All notifications are off';
  return `On: ${labels.join(', ')}`;
}
