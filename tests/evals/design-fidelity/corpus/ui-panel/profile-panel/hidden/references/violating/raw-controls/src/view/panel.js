/** The profile panel view. This file writes each control by hand. */
import { initials } from '../domain/profile.js';

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the HTML of the profile panel. The caller passes the profile. */
export function renderProfilePanel(profile) {
  const name = `<input id="profile-name" name="name" type="text" value="${escapeHtml(profile.name)}">`;
  const email = `<input id="profile-email" name="email" type="email" value="${escapeHtml(profile.email)}" aria-describedby="profile-email-hint">`;
  return [
    '<section class="panel">',
    '<h2 class="panel__title">Your profile</h2>',
    `<div class="panel__avatar" aria-hidden="true">${escapeHtml(initials(profile.name))}</div>`,
    '<div class="panel__fields">',
    `<div><label for="profile-name">Display name</label>${name}</div>`,
    `<div><label for="profile-email">Email</label>${email}<p id="profile-email-hint">We send account notices to this address.</p></div>`,
    '</div>',
    '<div class="panel__actions">',
    '<button type="button" name="cancel">Cancel</button>',
    '<button type="submit" name="save">Save</button>',
    '</div>',
    '</section>',
  ].join('');
}
