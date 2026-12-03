/** The notification settings view. */
import { button, select, toggle } from '#control-kit';
import { FREQUENCIES } from '../config/frequencies.js';
import { CHANNELS, summaryLine } from './model.js';

/** Returns the HTML of the settings panel. The optional prefix starts each control id, so two panels on one page keep distinct ids. */
export function renderSettings(settings, idPrefix = '') {
  const rows = CHANNELS.map(({ key, label, description }) => {
    const control = toggle({ id: `${idPrefix}notify-${key}`, name: key, label, description, checked: settings[key] });
    return `<div class="settings__row">${control}</div>`;
  }).join('');
  const digest = select({ id: `${idPrefix}notify-digest`, name: 'digest', label: 'Email digest', options: FREQUENCIES, value: settings.digest });
  const reset = button({ name: 'reset', label: 'Reset', variant: 'quiet', type: 'button' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return [
    '<form class="settings">',
    '<h2 class="settings__title">Notifications</h2>',
    `<p class="settings__summary">${summaryLine(settings)}</p>`,
    `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows}</fieldset>`,
    `<div class="settings__digest">${digest}</div>`,
    `<div class="settings__actions">${reset}${save}</div>`,
    '</form>',
  ].join('');
}
