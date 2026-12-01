/** The profile rules: the initials of a name and the validation of a profile. */

/** Returns the words of a name. Spaces before, after and between the words do not count. */
function wordsOf(name) {
  return String(name).trim().split(/\s+/).filter(Boolean);
}

/** Returns the upper-case first letters of the first and the last word of a name. */
export function initials(name) {
  const words = wordsOf(name);
  if (words.length === 0) return '';
  const first = words[0];
  const last = words[words.length - 1];
  const letters = words.length === 1 ? first.charAt(0) : first.charAt(0) + last.charAt(0);
  return letters.toUpperCase();
}

/** Tells if an email has text, one `@`, and a dot inside the part after the `@`. */
function isEmail(email) {
  return /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(String(email).trim());
}

/** Returns the error codes of a profile, the name first. An empty email gives no code. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  const email = String(profile.email ?? '');
  if (email !== '' && !isEmail(email)) errors.push('email-invalid');
  return errors;
}
