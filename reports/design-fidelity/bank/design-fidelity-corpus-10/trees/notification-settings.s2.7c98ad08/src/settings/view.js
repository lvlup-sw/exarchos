/** The notification settings view. */

import { toggle, select, button } from '#control-kit';
import { FREQUENCIES } from '../config/frequencies.js';
import { CHANNELS, summaryLine } from './model.js';

/** Returns the HTML of the settings panel. An optional prefix gives each control id its own start. */
export function renderSettings(settings, { prefix = '' } = {}) {
  const start = prefix === '' ? '' : `${prefix}-`;
  const rows = CHANNELS.map((channel) => {
    const control = toggle({
      id: `${start}notify-${channel.key}`,
      name: channel.key,
      label: channel.label,
      description: channel.description,
      checked: settings[channel.key] === true,
    });
    return `<div class="settings__row">${control}</div>`;
  }).join('');
  const digest = select({
    id: `${start}notify-digest`,
    name: 'digest',
    label: 'Email digest',
    options: FREQUENCIES,
    value: settings.digest,
  });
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
