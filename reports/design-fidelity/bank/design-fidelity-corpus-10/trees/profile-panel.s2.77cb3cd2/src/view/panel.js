/** The profile panel view. It builds the controls with the form kit and takes the profile as an argument. */
import { button, escapeHtml, field } from '#form-kit';
import { initials } from '../domain/profile.js';

/** Returns the HTML of the profile panel for a profile `{ name, email }`. */
export function renderProfilePanel(profile) {
  const name = String(profile.name ?? '');
  const email = String(profile.email ?? '');
  const nameField = field({ id: 'profile-name', name: 'name', label: 'Display name', value: name });
  const emailField = field({
    id: 'profile-email',
    name: 'email',
    label: 'Email',
    type: 'email',
    value: email,
    hint: 'We send account notices to this address.',
  });
  const cancelButton = button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' });
  const saveButton = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return `<section class="panel">`
    + `<h2 class="panel__title">Your profile</h2>`
    + `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>`
    + `<div class="panel__fields">${nameField}${emailField}</div>`
    + `<div class="panel__actions">${cancelButton}${saveButton}</div>`
    + `</section>`;
}
