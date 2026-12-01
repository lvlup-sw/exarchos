/** The notification settings view. Each control comes from the control kit. `rows.js` builds the switches. */
import { button, escapeHtml, select } from '#control-kit';

import { CHANNELS, digestChoices, summaryLine } from './model.js';
import { channelRow } from './rows.js';

/** Returns the channel group: the legend and one row for each channel. */
function channelGroup(settings) {
  const rows = CHANNELS.map((channel) => channelRow(channel, Boolean(settings[channel.key]))).join('');
  return `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows}</fieldset>`;
}

/** Returns the digest choice and the two buttons. Reset comes before Save. */
function footer(settings) {
  const digest = select({ id: 'notify-digest', name: 'digest', label: 'Email digest', options: digestChoices(), value: settings.digest });
  const reset = button({ name: 'reset', label: 'Reset', variant: 'quiet' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return `<div class="settings__digest">${digest}</div><div class="settings__actions">${reset}${save}</div>`;
}

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const title = '<h2 class="settings__title">Notifications</h2>';
  const summary = `<p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`;
  return `<form class="settings">${title}${summary}${channelGroup(settings)}${footer(settings)}</form>`;
}
