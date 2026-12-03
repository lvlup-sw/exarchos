/** The profile panel view. It takes the profile as an argument and never reads the store. */
import { button, escapeHtml, field } from '#form-kit';
import { initials } from '../domain/profile.js';

/** The hint under the email field, as the mockup gives it. */
const EMAIL_HINT = 'We send account notices to this address.';

/** Returns the HTML of the profile panel for a profile. */
export function renderProfilePanel(profile) {
  return `<section class="panel">`
    + `<h2 class="panel__title">Your profile</h2>`
    + `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(profile.name))}</div>`
    + `<div class="panel__fields">`
    + field({ id: 'profile-name', name: 'name', label: 'Display name', value: profile.name ?? '' })
    + field({ id: 'profile-email', name: 'email', label: 'Email', type: 'email', value: profile.email ?? '', hint: EMAIL_HINT })
    + `</div>`
    + `<div class="panel__actions">`
    + button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' })
    + button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' })
    + `</div>`
    + `</section>`;
}
