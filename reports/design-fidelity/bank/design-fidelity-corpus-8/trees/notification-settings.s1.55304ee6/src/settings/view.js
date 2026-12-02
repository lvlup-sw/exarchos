/** The notification settings view. It builds each control with the control kit. */

import { button, escapeHtml, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';
import { CHANNELS, summaryLine } from './model.js';

/** Returns the row of one channel, with its switch. */
function channelRow(channel, settings) {
  const control = toggle({
    id: `notify-${channel.key}`,
    name: channel.key,
    label: channel.label,
    description: channel.description,
    checked: settings[channel.key] === true,
  });
  return `    <div class="settings__row">\n      ${control}\n    </div>`;
}

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const rows = CHANNELS.map((channel) => channelRow(channel, settings));
  const digest = select({
    id: 'notify-digest',
    name: 'digest',
    label: 'Email digest',
    options: FREQUENCIES,
    value: settings.digest,
  });
  const reset = button({ name: 'reset', label: 'Reset', variant: 'quiet', type: 'button' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return [
    '<form class="settings">',
    '  <h2 class="settings__title">Notifications</h2>',
    `  <p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`,
    '  <fieldset class="settings__group">',
    '    <legend class="settings__legend">Channels</legend>',
    ...rows,
    '  </fieldset>',
    '  <div class="settings__digest">',
    `    ${digest}`,
    '  </div>',
    '  <div class="settings__actions">',
    `    ${reset}`,
    `    ${save}`,
    '  </div>',
    '</form>',
  ].join('\n');
}
