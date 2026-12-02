/** The profile panel view. It takes the profile as an argument and builds the controls with the form kit. */
import { button, escapeHtml, field } from '#form-kit';

import { initials } from '../domain/profile.js';

/** Returns the HTML of the profile panel: title, avatar, the two fields, then Cancel and Save. */
export function renderProfilePanel(profile) {
  const name = profile?.name ?? '';
  const email = profile?.email ?? '';
  const nameField = field({ id: 'profile-name', name: 'name', label: 'Display name', value: name, type: 'text' });
  const emailField = field({
    id: 'profile-email',
    name: 'email',
    label: 'Email',
    value: email,
    type: 'email',
    hint: 'We send account notices to this address.',
  });
  const cancel = button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return [
    '<section class="panel">',
    '<h2 class="panel__title">Your profile</h2>',
    `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>`,
    `<div class="panel__fields">${nameField}${emailField}</div>`,
    `<div class="panel__actions">${cancel}${save}</div>`,
    '</section>',
  ].join('');
}
