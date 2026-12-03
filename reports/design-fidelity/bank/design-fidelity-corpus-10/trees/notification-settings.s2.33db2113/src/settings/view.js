/** The notification settings view. It builds the panel from the control kit and the settings rules. */

import { button, escapeHtml, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';
import { CHANNELS, summaryLine } from './model.js';

/** The description of each channel, shown under its label. */
const DESCRIPTIONS = {
  email: 'Order updates and receipts.',
  push: 'Alerts on this device.',
  sms: 'Text messages for urgent alerts.',
};

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const rows = CHANNELS.map((channel) => `<div class="settings__row">${toggle({
    id: `notify-${channel.key}`,
    name: channel.key,
    label: channel.label,
    description: DESCRIPTIONS[channel.key],
    checked: settings[channel.key] === true,
  })}</div>`).join('');
  const digest = select({
    id: 'notify-digest',
    name: 'digest',
    label: 'Email digest',
    options: FREQUENCIES,
    value: settings.digest,
  });
  const reset = button({ name: 'reset', label: 'Reset', variant: 'quiet', type: 'button' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return `<form class="settings">`
    + `<h2 class="settings__title">Notifications</h2>`
    + `<p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`
    + `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows}</fieldset>`
    + `<div class="settings__digest">${digest}</div>`
    + `<div class="settings__actions">${reset}${save}</div>`
    + `</form>`;
}
