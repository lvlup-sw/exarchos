/** The profile panel view. Each control comes from the form kit, through `controls.js`. */
import { initials } from '../domain/profile.js';

import { button, escapeHtml, field } from './controls.js';

/** The two text fields of the panel, in display order. */
const FIELDS = [
  { id: 'profile-name', name: 'name', label: 'Display name', type: 'text', hint: '' },
  { id: 'profile-email', name: 'email', label: 'Email', type: 'email', hint: 'We send account notices to this address.' },
];

/** Returns the HTML of the two buttons. Cancel comes before Save. */
function actions() {
  const cancel = button({ name: 'cancel', label: 'Cancel', variant: 'quiet' });
  const save = button({ name: 'save', label: 'Save', variant: 'primary', type: 'submit' });
  return `<div class="panel__actions">${cancel}${save}</div>`;
}

/** Returns the HTML of the profile panel. The caller passes the profile. */
export function renderProfilePanel(profile) {
  const fields = FIELDS.map((entry) => field({ ...entry, value: profile[entry.name] })).join('');
  const avatar = `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(profile.name))}</div>`;
  const title = '<h2 class="panel__title">Your profile</h2>';
  return `<section class="panel">${title}${avatar}<div class="panel__fields">${fields}</div>${actions()}</section>`;
}
