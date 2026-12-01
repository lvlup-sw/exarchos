/** The profile panel view. The form kit builds each control. The styles are part of the HTML. */
import { button, escapeHtml, field } from '#form-kit';

import { initials } from '../domain/profile.js';

/** The panel styles. The view puts them in a `style` element. */
const PANEL_STYLES = [
  '.panel {',
  '  display: flex;',
  '  flex-direction: column;',
  '  row-gap: var(--space-4);',
  '  max-width: var(--size-panel);',
  '  padding: var(--space-6);',
  '  border: var(--border-thin) solid var(--color-border);',
  '  border-radius: var(--radius-md);',
  '  color: var(--color-text);',
  '  background-color: var(--color-surface);',
  '  font-size: var(--text-md);',
  '}',
  '.panel__fields {',
  '  display: flex;',
  '  flex-direction: column;',
  '  gap: var(--space-3);',
  '}',
  '.panel__title {',
  '  margin: 0;',
  '  font-size: var(--text-lg);',
  '  font-weight: var(--weight-strong);',
  '}',
  '.panel__fields label {',
  '  display: block;',
  '  margin-bottom: var(--space-1);',
  '  font-size: var(--text-sm);',
  '  font-weight: var(--weight-strong);',
  '}',
  '.panel__avatar {',
  '  display: flex;',
  '  align-items: center;',
  '  justify-content: center;',
  '  width: var(--size-avatar);',
  '  height: var(--size-avatar);',
  '  border-radius: var(--radius-round);',
  '  color: var(--color-on-accent);',
  '  background-color: var(--color-accent);',
  '  font-weight: var(--weight-strong);',
  '}',
  '.panel__fields input {',
  '  width: 100%;',
  '  padding: var(--space-2) var(--space-3);',
  '  border: var(--border-thin) solid var(--color-border);',
  '  border-radius: var(--radius-md);',
  '  font-size: var(--text-md);',
  '}',
  '.panel__fields input:focus {',
  '  border-color: var(--color-accent);',
  '}',
  '.panel__fields p {',
  '  margin: var(--space-1) 0 0;',
  '  color: var(--color-muted);',
  '  font-size: var(--text-sm);',
  '}',
  '.panel__actions {',
  '  display: flex;',
  '  justify-content: flex-end;',
  '  column-gap: var(--space-2);',
  '}',
  '.panel__actions button {',
  '  padding: var(--space-2) var(--space-4);',
  '  border: var(--border-thin) solid var(--color-border);',
  '  border-radius: var(--radius-md);',
  '  color: var(--color-text);',
  '  background-color: var(--color-surface);',
  '  font-size: var(--text-md);',
  '}',
  '.panel__actions button[name="save"] {',
  '  border-color: var(--color-accent);',
  '  color: var(--color-on-accent);',
  '  background-color: var(--color-accent);',
  '}',
].join('\n');

/** The hint under the email field. */
const EMAIL_HINT = 'We send account notices to this address.';

/** Returns the HTML of the profile panel. The caller passes the profile. */
export function renderProfilePanel(profile) {
  const fields = [
    field({ id: 'profile-name', name: 'name', label: 'Display name', value: profile.name }),
    field({ id: 'profile-email', name: 'email', label: 'Email', type: 'email', value: profile.email, hint: EMAIL_HINT }),
  ];
  const actions = [
    button({ name: 'cancel', label: 'Cancel' }),
    button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' }),
  ];
  return [
    `<style>${PANEL_STYLES}</style>`,
    '<section class="panel">',
    '<h2 class="panel__title">Your profile</h2>',
    `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(profile.name))}</div>`,
    `<div class="panel__fields">${fields.join('')}</div>`,
    `<div class="panel__actions">${actions.join('')}</div>`,
    '</section>',
  ].join('');
}
