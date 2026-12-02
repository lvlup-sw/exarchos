/** The profile panel view. It takes the profile as an argument and builds each control with the form kit. */
import { button, escapeHtml, field } from '#form-kit';

import { initials } from '../domain/profile.js';

/** The hint below the email field. */
const EMAIL_HINT = 'We send account notices to this address.';

/**
 * Returns the HTML of the profile panel for a profile `{ name, email }`.
 * The order is the title, the avatar, the two fields, then Cancel and Save.
 */
export function renderProfilePanel(profile) {
  const name = String(profile?.name ?? '');
  const email = String(profile?.email ?? '');
  const title = '<h2 class="panel__title">Your profile</h2>';
  const avatar = `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>`;
  const fields = [
    field({ id: 'profile-name', name: 'name', label: 'Display name', value: name, type: 'text' }),
    field({ id: 'profile-email', name: 'email', label: 'Email', value: email, type: 'email', hint: EMAIL_HINT }),
  ].join('');
  const actions = [
    button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' }),
    button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' }),
  ].join('');
  return [
    '<section class="panel">',
    title,
    avatar,
    `<div class="panel__fields">${fields}</div>`,
    `<div class="panel__actions">${actions}</div>`,
    '</section>',
  ].join('');
}
