/** The profile panel view. It takes the profile as an argument and never reads the store. */
import { button, escapeHtml, field } from '#form-kit';
import { initials } from '../domain/profile.js';

/** The hint under the email field. */
const EMAIL_HINT = 'We use this address for sign-in and account notices.';

/** Returns the HTML of the profile panel. */
export function renderProfilePanel(profile) {
  const nameField = field({ id: 'profile-name', name: 'name', label: 'Display name', value: profile.name });
  const emailField = field({
    id: 'profile-email',
    name: 'email',
    label: 'Email',
    type: 'email',
    value: profile.email,
    hint: EMAIL_HINT,
  });
  const cancelButton = button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' });
  const saveButton = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return `<section class="panel"><h2 class="panel__title">Your profile</h2><div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(profile.name))}</div><div class="panel__fields">${nameField}${emailField}</div><div class="panel__actions">${cancelButton}${saveButton}</div></section>`;
}
