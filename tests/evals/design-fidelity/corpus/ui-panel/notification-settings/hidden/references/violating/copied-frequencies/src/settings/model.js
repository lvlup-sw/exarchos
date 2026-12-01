/** The notification settings rules: complete settings and the summary line. */

/** The digest choices. The last one is the choice of a new account. */
const DIGESTS = ['never', 'daily', 'weekly'];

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
  const known = DIGESTS.includes(input.digest);
  settings.digest = known ? input.digest : 'weekly';
  if (!settings.email) settings.digest = 'never';
  return settings;
}

/** Returns the labels of the channels that are on, in display order, or a line for none. */
export function summaryLine(settings) {
  const on = CHANNELS.filter((channel) => settings[channel.key] === true).map((channel) => channel.label);
  return on.length === 0 ? 'All notifications are off' : `On: ${on.join(', ')}`;
}
