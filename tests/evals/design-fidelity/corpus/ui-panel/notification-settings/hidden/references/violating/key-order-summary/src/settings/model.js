/** The notification settings rules: complete settings and the summary line. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel in display order, with its label, its description and its default. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', initial: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', initial: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', initial: false },
];

/** Returns complete settings. An absent channel takes its default, and no other key stays. */
export function normalizeSettings(input = {}) {
  const settings = {};
  for (const channel of CHANNELS) {
    settings[channel.key] = typeof input[channel.key] === 'boolean' ? input[channel.key] : channel.initial;
  }
  const known = FREQUENCIES.some((choice) => choice.value === input.digest);
  settings.digest = known ? input.digest : DEFAULT_FREQUENCY;
  if (!settings.email) settings.digest = 'never';
  return settings;
}

/** Returns the labels of the channels that are on, in the key order of the settings, or a line for none. */
export function summaryLine(settings) {
  const labels = Object.fromEntries(CHANNELS.map((channel) => [channel.key, channel.label]));
  const on = Object.keys(settings)
    .filter((key) => key in labels && settings[key] === true)
    .map((key) => labels[key]);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
