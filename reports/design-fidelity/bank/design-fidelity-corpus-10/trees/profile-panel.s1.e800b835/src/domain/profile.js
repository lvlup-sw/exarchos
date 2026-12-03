/** The profile rules. */

/** Returns the first letter of a word in upper case, by code point. */
function firstLetter(word) {
  return String.fromCodePoint(word.codePointAt(0)).toUpperCase();
}

/** Returns the initials of a name. A name with no word gives an empty string. */
export function initials(name) {
  const words = String(name ?? '').split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  if (words.length === 1) return firstLetter(words[0]);
  return firstLetter(words[0]) + firstLetter(words[words.length - 1]);
}

/** Returns true when the text has one at sign and a dot inside the domain. */
function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email.trim());
}

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const errors = [];
  const name = typeof profile?.name === 'string' ? profile.name : '';
  if (name.trim() === '') errors.push('name-required');
  if (!isValidEmail(profile?.email)) errors.push('email-invalid');
  return errors;
}
