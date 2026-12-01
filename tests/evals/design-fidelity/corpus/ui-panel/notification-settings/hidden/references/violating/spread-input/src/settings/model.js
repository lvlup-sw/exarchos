/** The notification settings rules: complete settings and the summary line. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel in display order, with its label, its description and its default. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', initial: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', initial: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', initial: false },
];

/** The settings of a new account. */
const DEFAULTS = { email: true, push: false, sms: false, digest: DEFAULT_FREQUENCY };

/** Returns complete settings. The input goes over the defaults. */
export function normalizeSettings(input = {}) {
  const settings = { ...DEFAULTS, ...input };
  if (!FREQUENCIES.some((choice) => choice.value === settings.digest)) settings.digest = DEFAULT_FREQUENCY;
  if (!settings.email) settings.digest = 'never';
  return settings;
}

/** Returns the labels of the channels that are on, in display order, or a line for none. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
