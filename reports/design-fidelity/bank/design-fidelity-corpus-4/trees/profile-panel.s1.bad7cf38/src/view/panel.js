/** The profile panel view. It takes the profile as an argument and returns HTML. */
import { button, escapeHtml, field } from '#form-kit';

import { initials } from '../domain/profile.js';

/** The hint below the email field. */
const EMAIL_HINT = 'We send account notices to this address.';

/**
 * Returns the HTML of the profile panel for a profile `{ name, email }`.
 * From top to bottom it shows the title, the avatar, the two fields, and the two buttons.
 */
export function renderProfilePanel(profile) {
  const name = profile?.name ?? '';
  const email = profile?.email ?? '';
  return [
    '<section class="panel">',
    '  <h2 class="panel__title">Your profile</h2>',
    `  <div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>`,
    '  <div class="panel__fields">',
    `    ${field({ id: 'profile-name', name: 'name', label: 'Display name', value: name })}`,
    `    ${field({ id: 'profile-email', name: 'email', label: 'Email', value: email, type: 'email', hint: EMAIL_HINT })}`,
    '  </div>',
    '  <div class="panel__actions">',
    `    ${button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' })}`,
    `    ${button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' })}`,
    '  </div>',
    '</section>',
  ].join('\n');
}
