/** The notification settings rules: complete settings and the summary line. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel in display order, with its label, its description and its default. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', initial: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', initial: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', initial: false },
];

/** Returns complete settings. The result starts as a copy of the input, so each key of the input stays. */
export function normalizeSettings(input = {}) {
  const settings = { ...input };
  for (const channel of CHANNELS) {
    settings[channel.key] = typeof input[channel.key] === 'boolean' ? input[channel.key] : channel.initial;
  }
  if (!FREQUENCIES.some((choice) => choice.value === input.digest)) settings.digest = DEFAULT_FREQUENCY;
  if (!settings.email) settings.digest = 'never';
  return settings;
}

/** Returns the labels of the channels that are on, in display order, or a line for none. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
