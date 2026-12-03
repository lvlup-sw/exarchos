/** The notification settings view: the HTML of the panel, built from the control kit. */
import { button, escapeHtml, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';
import { CHANNELS } from './channels.js';
import { summaryLine } from './model.js';

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const switches = CHANNELS.map((channel) => `<div class="settings__row">${toggle({
    id: `notify-${channel.key}`,
    name: channel.key,
    label: channel.label,
    description: channel.description,
    checked: settings[channel.key] === true,
  })}</div>`).join('');
  const digest = select({
    id: 'notify-digest',
    name: 'digest',
    label: 'Email digest',
    options: FREQUENCIES,
    value: settings.digest,
  });
  const reset = button({ name: 'reset', label: 'Reset', variant: 'quiet' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return `<form class="settings">`
    + `<h2 class="settings__title">Notifications</h2>`
    + `<p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`
    + `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${switches}</fieldset>`
    + `<div class="settings__digest">${digest}</div>`
    + `<div class="settings__actions">${reset}${save}</div>`
    + `</form>`;
}
