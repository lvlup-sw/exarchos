/** The notification settings rules. Channels, defaults and labels are read from this module. */

import { DEFAULT_FREQUENCY, FREQUENCIES } from '../config/frequencies.js';

/** The channels of the panel, in display order. */
export const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.', defaultOn: true },
  { key: 'push', label: 'Push', description: 'Alerts on this device.', defaultOn: false },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.', defaultOn: false },
];

/** Returns complete settings for an input that can lack keys or hold keys of older versions. */
export function normalizeSettings(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const settings = {};
  for (const channel of CHANNELS) {
    const value = source[channel.key];
    settings[channel.key] = typeof value === 'boolean' ? value : channel.defaultOn;
  }
  const digestValues = FREQUENCIES.map((frequency) => frequency.value);
  settings.digest = digestValues.includes(source.digest) ? source.digest : DEFAULT_FREQUENCY;
  return settings;
}

/** Returns the summary line of complete settings. */
export function summaryLine(settings) {
  const onLabels = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return onLabels.length === 0 ? 'All notifications are off' : `On: ${onLabels.join(', ')}`;
}
