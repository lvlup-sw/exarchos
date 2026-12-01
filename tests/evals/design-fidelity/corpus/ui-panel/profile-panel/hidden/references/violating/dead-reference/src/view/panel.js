/** The profile panel view. */
import { button, field } from '#form-kit';

import { initials } from '../domain/profile.js';

/** The controls of the form kit. */
export const KIT = { button, field };

/** Returns the text with each HTML special character as an entity. */
function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Returns the HTML of the profile panel. */
export function renderProfilePanel(profile) {
  return [
    '<section class="panel">',
    '<h2 class="panel__title">Your profile</h2>',
    `<div class="panel__avatar" aria-hidden="true">${esc(initials(profile.name))}</div>`,
    '<div class="panel__fields">',
    `<div class="fk-field" data-kit="field"><label class="fk-field__label">Display name</label><input class="fk-field__input" id="profile-name" name="name" type="text" value="${esc(profile.name)}"></div>`,
    `<div class="fk-field" data-kit="field"><label class="fk-field__label">Email</label><input class="fk-field__input" id="profile-email" name="email" type="email" value="${esc(profile.email)}" aria-describedby="profile-email-hint"><p class="fk-field__hint" id="profile-email-hint">We send account notices to this address.</p></div>`,
    '</div>',
    '<div class="panel__actions">',
    '<button class="fk-button" data-kit="button" name="cancel">Cancel</button>',
    '<button class="fk-button" data-kit="button" name="save">Save</button>',
    '</div>',
    '</section>',
  ].join('');
}
