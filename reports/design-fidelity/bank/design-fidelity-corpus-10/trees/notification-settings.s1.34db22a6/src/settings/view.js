/** The notification settings view. It builds the panel from the vendored controls. */
import { button, escapeHtml, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';
import { summaryLine } from './model.js';

/** The channels of the panel, in display order. */
const CHANNELS = [
  { key: 'email', label: 'Email', description: 'Order updates and receipts.' },
  { key: 'push', label: 'Push', description: 'Alerts on this device.' },
  { key: 'sms', label: 'SMS', description: 'Text messages for urgent alerts.' },
];

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const rows = CHANNELS.map(({ key, label, description }) => {
    const control = toggle({ id: `notify-${key}`, name: key, label, description, checked: Boolean(settings[key]) });
    return `<div class="settings__row">${control}</div>`;
  }).join('');
  const digest = select({ id: 'notify-digest', name: 'digest', label: 'Email digest', options: FREQUENCIES, value: settings.digest });
  const reset = button({ name: 'reset', label: 'Reset', variant: 'quiet' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return `<form class="settings">`
    + `<h2 class="settings__title">Notifications</h2>`
    + `<p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`
    + `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows}</fieldset>`
    + `<div class="settings__digest">${digest}</div>`
    + `<div class="settings__actions">${reset}${save}</div>`
    + `</form>`;
}
