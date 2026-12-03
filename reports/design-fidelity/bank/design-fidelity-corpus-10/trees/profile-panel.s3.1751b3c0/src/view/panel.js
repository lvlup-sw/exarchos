/** The profile panel view. */
import { field, button, escapeHtml } from '#form-kit';
import { initials } from '../domain/profile.js';

/** Returns the HTML of the profile panel. */
export function renderProfilePanel(profile) {
  const name = profile?.name ?? '';
  const email = profile?.email ?? '';
  const fields = [
    field({ id: 'profile-name', name: 'name', label: 'Display name', value: name }),
    field({
      id: 'profile-email',
      name: 'email',
      label: 'Email',
      type: 'email',
      value: email,
      hint: 'We send account notices to this address.',
    }),
  ].join('');
  const actions = [
    button({ name: 'cancel', label: 'Cancel', variant: 'quiet' }),
    button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' }),
  ].join('');
  return `<section class="panel">`
    + `<h2 class="panel__title">Your profile</h2>`
    + `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>`
    + `<div class="panel__fields">${fields}</div>`
    + `<div class="panel__actions">${actions}</div>`
    + `</section>`;
}
