/** The notification settings view. */
import { button, escapeHtml, select, toggle } from '#control-kit';
import { FREQUENCIES } from '../config/frequencies.js';
import { CHANNELS, summaryLine } from './model.js';

/** Returns the HTML of the settings panel. An optional prefix gives each control id its own namespace. */
export function renderSettings(settings, { idPrefix = '' } = {}) {
  const base = idPrefix ? `${idPrefix}-notify` : 'notify';
  const rows = CHANNELS.map(({ key, label, description }) => {
    const control = toggle({ id: `${base}-${key}`, name: key, label, description, checked: settings[key] === true });
    return `<div class="settings__row">${control}</div>`;
  }).join('');
  const digest = select({
    id: `${base}-digest`,
    name: 'digest',
    label: 'Email digest',
    options: FREQUENCIES,
    value: settings.digest,
  });
  const reset = button({ name: 'reset', label: 'Reset', variant: 'quiet' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return [
    '<form class="settings">',
    '<h2 class="settings__title">Notifications</h2>',
    `<p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`,
    `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows}</fieldset>`,
    `<div class="settings__digest">${digest}</div>`,
    `<div class="settings__actions">${reset}${save}</div>`,
    '</form>',
  ].join('');
}
