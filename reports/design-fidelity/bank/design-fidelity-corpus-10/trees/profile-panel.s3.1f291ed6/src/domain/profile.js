/** The profile rules. They hold no state and read nothing outside their arguments. */

/** Returns the text of a value, or an empty string when the value is not text. */
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

/** Returns the upper case first letter of a word. */
function firstLetter(word) {
  return String.fromCodePoint(word.codePointAt(0)).toUpperCase();
}

/** Returns the initials of a name: the first letter of the first and of the last word. */
export function initials(name) {
  const words = textOf(name).split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  if (words.length === 1) return firstLetter(words[0]);
  return firstLetter(words[0]) + firstLetter(words[words.length - 1]);
}

/** Returns true when the email has text, one at sign, and a dot inside the domain. */
function isValidEmail(email) {
  if (/\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '') return false;
  const dot = domain.indexOf('.');
  return dot > 0 && domain.lastIndexOf('.') < domain.length - 1;
}

/** Returns the error codes of a profile, name first. */
export function validateProfile(profile) {
  const errors = [];
  if (textOf(profile?.name).trim() === '') errors.push('name-required');
  if (!isValidEmail(textOf(profile?.email))) errors.push('email-invalid');
  return errors;
}
