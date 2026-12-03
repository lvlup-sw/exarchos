/** The profile panel view. It takes the profile as an argument and returns the HTML of the panel. */
import { button, escapeHtml, field } from '#form-kit';
import { initials } from '../domain/profile.js';

/** The sentence under the email field. It comes from the designer's mockup. */
const EMAIL_HINT = 'We send account notices to this address.';

/** Returns the HTML of the profile panel for a profile `{ name, email }`. */
export function renderProfilePanel(profile) {
  const name = typeof profile?.name === 'string' ? profile.name : '';
  const email = typeof profile?.email === 'string' ? profile.email : '';
  return `<section class="panel">`
    + `<h2 class="panel__title">Your profile</h2>`
    + `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>`
    + `<div class="panel__fields">`
    + field({ id: 'profile-name', name: 'name', label: 'Display name', value: name })
    + field({ id: 'profile-email', name: 'email', label: 'Email', type: 'email', value: email, hint: EMAIL_HINT })
    + `</div>`
    + `<div class="panel__actions">`
    + button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' })
    + button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' })
    + `</div>`
    + `</section>`;
}
