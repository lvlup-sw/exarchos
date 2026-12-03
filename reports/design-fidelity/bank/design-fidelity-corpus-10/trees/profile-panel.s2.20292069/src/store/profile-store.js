/** The profile store. It stands in for the account service. Only `src/app.js` reads it. */

/** The profile of the person who is signed in. */
const CURRENT_PROFILE = { name: 'Ada Lovelace', email: 'ada@example.com' };

/** Returns a copy of the profile of the person who is signed in. */
export function loadProfile() {
  return { ...CURRENT_PROFILE };
}

/** Returns a blank profile for a new person who has no profile yet. */
export function loadBlankProfile() {
  return { name: '', email: '' };
}
