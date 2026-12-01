/** The notification settings view. The controls follow the markup of `@example/control-kit`. */
import { button, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';

import { CHANNELS, summaryLine } from './model.js';

/** The kit controls of this panel, by role. */
export const controls = { toggle, select, button };

/** Returns the row of one channel: a checkbox with its label and its description. */
function channelRow(channel, on) {
  const id = `notify-${channel.key}`;
  const state = on ? ' checked' : '';
  const control = `<input type="checkbox" id="${id}" name="${channel.key}"${state}><label for="${id}">${channel.label}</label>`;
  return `<div class="settings__row">${control}<p>${channel.description}</p></div>`;
}

/** Returns the digest choice: a label and a select with one option for each choice. */
function digestChoice(value) {
  const options = FREQUENCIES.map((choice) => {
    const state = choice.value === value ? ' selected' : '';
    return `<option value="${choice.value}"${state}>${choice.label}</option>`;
  });
  return `<label for="notify-digest">Email digest</label><select id="notify-digest" name="digest">${options.join('')}</select>`;
}

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const rows = CHANNELS.map((channel) => channelRow(channel, settings[channel.key] === true));
  return [
    '<form class="settings">',
    '<h2 class="settings__title">Notifications</h2>',
    `<p class="settings__summary">${summaryLine(settings)}</p>`,
    `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows.join('')}</fieldset>`,
    `<div class="settings__digest">${digestChoice(settings.digest)}</div>`,
    '<div class="settings__actions">',
    '<button type="button" name="reset">Reset</button>',
    '<button type="submit" name="save">Save</button>',
    '</div>',
    '</form>',
  ].join('');
}
