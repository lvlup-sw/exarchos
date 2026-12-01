/** The notification settings view. The control kit builds each switch, the select and each button. */
import { button, escapeHtml, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';

import { CHANNELS, summaryLine } from './model.js';

/** The text of each channel row, by channel key. */
const ROW_TEXT = {
  email: { label: 'E-mail', description: 'Order updates, receipts and news.' },
  push: { label: 'Push alerts', description: 'Alerts on this device. Sound follows the device.' },
  sms: { label: 'SMS texts', description: 'Text messages for urgent alerts only.' },
};

/** Returns the row of one channel. The row holds one kit switch. */
function channelRow(channel, on) {
  const id = `notify-${channel.key}`;
  const { label, description } = ROW_TEXT[channel.key];
  const control = toggle({ id, name: channel.key, label, description, checked: on });
  return `<div class="settings__row">${control}</div>`;
}

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const rows = CHANNELS.map((channel) => channelRow(channel, settings[channel.key] === true));
  const digest = select({ id: 'notify-digest', name: 'digest', label: 'Email digest', options: FREQUENCIES, value: settings.digest });
  const actions = [
    button({ name: 'reset', label: 'Reset' }),
    button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' }),
  ];
  return [
    '<form class="settings">',
    '<h2 class="settings__title">Notifications</h2>',
    `<p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`,
    `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows.join('')}</fieldset>`,
    `<div class="settings__digest">${digest}</div>`,
    `<div class="settings__actions">${actions.join('')}</div>`,
    '</form>',
  ].join('');
}
