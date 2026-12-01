/** The notification settings view. The control kit builds each switch, the select and each button. */
import { button, escapeHtml, select, toggle } from '#control-kit';

import { CHANNELS, summaryLine } from './model.js';

/** The digest choices of the select, in display order. */
const DIGEST_OPTIONS = [
  { value: 'never', label: 'Never' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
];

/** Returns the row of one channel. The row holds one kit switch. */
function channelRow(channel, on) {
  const id = `notify-${channel.key}`;
  const control = toggle({ id, name: channel.key, label: channel.label, description: channel.description, checked: on });
  return `<div class="settings__row">${control}</div>`;
}

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const rows = CHANNELS.map((channel) => channelRow(channel, settings[channel.key] === true));
  const digest = select({ id: 'notify-digest', name: 'digest', label: 'Email digest', options: DIGEST_OPTIONS, value: settings.digest });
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
