/** The profile rules. The functions check the name and the email of a profile. */

/** Returns the upper-case first letter of a word. */
function firstLetter(word) {
  return Array.from(word)[0].toUpperCase();
}

/** Returns the initials of a name: the first letter of the first word and of the last word. */
export function initials(name) {
  const words = String(name).trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = firstLetter(words[0]);
  const last = words.length === 1 ? '' : firstLetter(words[words.length - 1]);
  return first + last;
}

/** Returns true when an email has text, one `@`, and a dot inside the part after the `@`. */
function isValidEmail(email) {
  const parts = String(email).split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local.trim() === '') return false;
  const dot = domain.indexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

/** Returns the error codes of a profile. An empty list means the profile is valid. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(profile.email ?? '')) errors.push('email-invalid');
  return errors;
}
