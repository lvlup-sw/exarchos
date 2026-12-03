/** The profile panel view. It returns the HTML of the panel for the profile it is given. */
import { button, escapeHtml, field } from '#form-kit';
import { initials } from '../domain/profile.js';

/** The hint under the email field. */
const EMAIL_HINT = 'We use this address for sign-in and account notices.';

/** Returns the HTML of the profile panel. */
export function renderProfilePanel(profile) {
  const name = profile.name ?? '';
  const email = profile.email ?? '';
  return `<section class="panel">
  <h2 class="panel__title">Your profile</h2>
  <div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(name))}</div>
  <div class="panel__fields">
    ${field({ id: 'profile-name', name: 'name', label: 'Display name', value: name })}
    ${field({ id: 'profile-email', name: 'email', label: 'Email', type: 'email', value: email, hint: EMAIL_HINT })}
  </div>
  <div class="panel__actions">
    ${button({ name: 'cancel', label: 'Cancel', variant: 'quiet', type: 'button' })}
    ${button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' })}
  </div>
</section>`;
}
