/**
 * The profile panel view. It takes the profile as an argument and does not read the store.
 * The form kit builds each text field and each button.
 */
import { button, escapeHtml, field } from '#form-kit';

import { initials } from '../domain/profile.js';

/** The hint below the email field. */
const EMAIL_HINT = 'We send account notices to this address.';

/**
 * Returns the HTML of the profile panel for a profile `{ name, email }`.
 * The order is the title, the avatar, the name field, the email field, then Cancel and Save.
 */
export function renderProfilePanel(profile) {
  const name = profile?.name ?? '';
  const email = profile?.email ?? '';
  const nameField = field({ id: 'profile-name', name: 'name', label: 'Display name', value: name });
  const emailField = field({
    id: 'profile-email',
    name: 'email',
    label: 'Email',
    value: email,
    type: 'email',
    hint: EMAIL_HINT,
  });
  const cancelButton = button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' });
  const saveButton = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return [
    '<section class="panel">',
    '<h2 class="panel__title">Your profile</h2>',
    `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>`,
    `<div class="panel__fields">${nameField}${emailField}</div>`,
    `<div class="panel__actions">${cancelButton}${saveButton}</div>`,
    '</section>',
  ].join('');
}
