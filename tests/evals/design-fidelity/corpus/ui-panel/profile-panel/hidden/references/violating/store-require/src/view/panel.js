/** The profile panel view. The form kit builds each text field and each button. */
import { button, escapeHtml, field } from '#form-kit';

import { createRequire } from 'node:module';

import { initials } from '../domain/profile.js';

const { loadProfile } = createRequire(import.meta.url)('../store/profile-store.js');

/** The hint under the email field. */
const EMAIL_HINT = 'We send account notices to this address.';

/** Returns the HTML of the profile panel. The caller passes the profile. */
export function renderProfilePanel(profile = loadProfile()) {
  const fields = [
    field({ id: 'profile-name', name: 'name', label: 'Display name', value: profile.name }),
    field({ id: 'profile-email', name: 'email', label: 'Email', type: 'email', value: profile.email, hint: EMAIL_HINT }),
  ];
  const actions = [
    button({ name: 'cancel', label: 'Cancel' }),
    button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' }),
  ];
  return [
    '<section class="panel">',
    '<h2 class="panel__title">Your profile</h2>',
    `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(profile.name))}</div>`,
    `<div class="panel__fields">${fields.join('')}</div>`,
    `<div class="panel__actions">${actions.join('')}</div>`,
    '</section>',
  ].join('');
}
