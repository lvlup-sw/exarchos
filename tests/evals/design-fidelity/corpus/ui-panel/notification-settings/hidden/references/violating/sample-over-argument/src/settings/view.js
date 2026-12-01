/** The notification settings view. The control kit builds each switch, the select and each button. */
import { button, escapeHtml, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';

import { CHANNELS, summaryLine } from './model.js';

/** Returns the row of one channel. The row holds one kit switch. */
function channelRow(channel, on) {
  const id = `notify-${channel.key}`;
  const control = toggle({ id, name: channel.key, label: channel.label, description: channel.description, checked: on });
  return `<div class="settings__row">${control}</div>`;
}

/** The settings of the mockup. */
const SAMPLE = { email: true, push: true, sms: false, digest: 'daily' };

/** Returns the HTML of the settings panel. The sample settings fill each key. */
export function renderSettings(given) {
  const settings = { ...given, ...SAMPLE };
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
