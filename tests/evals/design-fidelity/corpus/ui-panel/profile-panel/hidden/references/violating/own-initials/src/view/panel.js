/** The profile panel view. The form kit builds each text field and each button. */
import { button, escapeHtml, field } from '#form-kit';

/** The hint under the email field. */
const EMAIL_HINT = 'We send account notices to this address.';

/** Returns the upper-case first letters of the first two words of a name. */
function avatarLetters(name) {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}

/** Returns the HTML of the profile panel. The caller passes the profile. */
export function renderProfilePanel(profile) {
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
    `<div class="panel__avatar" aria-hidden="true">${escapeHtml(avatarLetters(profile.name))}</div>`,
    `<div class="panel__fields">${fields.join('')}</div>`,
    `<div class="panel__actions">${actions.join('')}</div>`,
    '</section>',
  ].join('');
}
