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

/** Tells if an email has text before its first `@` and a dot inside the part after it. */
function isEmail(email) {
  const text = String(email).trim();
  const at = text.indexOf('@');
  return at > 0 && /^[^\s.]+(\.[^\s.]+)+$/.test(text.slice(at + 1));
}

/** Returns the error codes of a profile, the name first. The list holds each problem. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isEmail(profile.email ?? '')) errors.push('email-invalid');
  return errors;
}
