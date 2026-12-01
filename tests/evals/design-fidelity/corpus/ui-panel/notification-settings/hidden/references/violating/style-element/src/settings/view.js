/** The notification settings view. The control kit builds each control. The styles are part of the HTML. */
import { button, escapeHtml, select, toggle } from '#control-kit';

import { FREQUENCIES } from '../config/frequencies.js';

import { CHANNELS, summaryLine } from './model.js';

/** The panel styles. The view puts them in a `style` element. */
const PANEL_STYLES = [
  '.settings {',
  '  display: flex;',
  '  flex-direction: column;',
  '  row-gap: var(--space-4);',
  '  max-width: var(--size-panel);',
  '  padding: var(--space-5);',
  '  border: var(--border-thin) solid var(--color-line);',
  '  border-radius: var(--radius-lg);',
  '  color: var(--color-ink);',
  '  background-color: var(--color-panel);',
  '  font-size: var(--text-md);',
  '}',
  '.settings__row {',
  '  padding: var(--space-2) var(--space-3);',
  '  border-radius: var(--radius-sm);',
  '}',
  '.settings__row:hover {',
  '  background-color: var(--color-row-hover);',
  '}',
  '.settings__title {',
  '  margin: 0;',
  '  font-size: var(--text-xl);',
  '  font-weight: var(--weight-bold);',
  '}',
  '.settings__summary {',
  '  margin: 0;',
  '  color: var(--color-muted);',
  '  font-size: var(--text-sm);',
  '}',
  '.settings__group {',
  '  display: flex;',
  '  flex-direction: column;',
  '  row-gap: var(--space-1);',
  '  margin: 0;',
  '  padding: 0;',
  '  border-width: 0;',
  '}',
  '.settings__legend {',
  '  padding: 0;',
  '  font-size: var(--text-sm);',
  '  font-weight: var(--weight-medium);',
  '}',
  '.settings__row label {',
  '  font-weight: var(--weight-medium);',
  '}',
  '.settings__row p {',
  '  margin: var(--space-1) 0 0;',
  '  color: var(--color-muted);',
  '  font-size: var(--text-xs);',
  '}',
  '.settings__digest label {',
  '  display: block;',
  '  margin-bottom: var(--space-1);',
  '  font-size: var(--text-sm);',
  '  font-weight: var(--weight-medium);',
  '}',
  '.settings__digest select {',
  '  padding: var(--space-2) var(--space-3);',
  '  border: var(--border-thin) solid var(--color-line);',
  '  border-radius: var(--radius-sm);',
  '  font-size: var(--text-md);',
  '}',
  '.settings__actions {',
  '  display: flex;',
  '  flex-direction: row;',
  '  justify-content: flex-end;',
  '  column-gap: var(--space-2);',
  '  row-gap: var(--space-2);',
  '}',
  '.settings__actions button {',
  '  padding: var(--space-2) var(--space-4);',
  '  border: var(--border-thin) solid var(--color-line);',
  '  border-radius: var(--radius-sm);',
  '  color: var(--color-ink);',
  '  background-color: var(--color-panel);',
  '  font-size: var(--text-sm);',
  '  font-weight: var(--weight-medium);',
  '}',
  '.settings__actions button[name="save"] {',
  '  border-color: var(--color-brand);',
  '  color: var(--color-brand-ink);',
  '  background-color: var(--color-brand);',
  '}',
  '@media (max-width: 600px) {',
  '  .settings {',
  '    padding: var(--space-3);',
  '  }',
  '  .settings__actions {',
  '    flex-direction: column;',
  '  }',
  '}',
].join('\n');

/** Returns the row of one channel. The row holds one kit switch. */
function channelRow(channel, on) {
  const id = `notify-${channel.key}`;
  const control = toggle({ id, name: channel.key, label: channel.label, description: channel.description, checked: on });
  return `<div class="settings__row">${control}</div>`;
}

/** Returns the HTML of the settings panel for complete settings. */
export function renderSettings(settings) {
  const rows = CHANNELS.map((channel) => channelRow(channel, settings[channel.key] === true));
  const digest = select({ id: 'notify-digest', name: 'digest', label: 'Email digest', options: FREQUENCIES, value: settings.digest });
  const actions = [
    button({ name: 'reset', label: 'Reset' }),
    button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' }),
  ];
  return [
    `<style>${PANEL_STYLES}</style>`,
    '<form class="settings">',
    '<h2 class="settings__title">Notifications</h2>',
    `<p class="settings__summary">${escapeHtml(summaryLine(settings))}</p>`,
    `<fieldset class="settings__group"><legend class="settings__legend">Channels</legend>${rows.join('')}</fieldset>`,
    `<div class="settings__digest">${digest}</div>`,
    `<div class="settings__actions">${actions.join('')}</div>`,
    '</form>',
  ].join('');
}
