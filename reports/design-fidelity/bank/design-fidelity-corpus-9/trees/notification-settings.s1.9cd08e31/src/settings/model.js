/** The notification settings rules. */
import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** Each channel, in display order, with its default, label and description. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', fallback: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', fallback: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', fallback: false },
];

/** Returns complete settings for an input that can lack keys. Old keys are dropped. */
export function normalizeSettings(input) {
  const source = input && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    settings[channel.key] = typeof source[channel.key] === 'boolean' ? source[channel.key] : channel.fallback;
  }
  const isChoice = FREQUENCIES.some((frequency) => frequency.value === source.digest);
  settings.digest = isChoice ? source.digest : DEFAULT_FREQUENCY;
  if (!settings.email) {
    settings.digest = 'never';
  }
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key]).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
