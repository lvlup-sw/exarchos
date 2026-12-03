/** The profile rules. A profile holds a display name and an email address. */

/** Returns the initials of a name: the first letter of the first word and of the last word, in upper case. */
export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = [...words[0]][0];
  const last = [...words[words.length - 1]][0];
  return (first + (words.length > 1 ? last : '')).toUpperCase();
}

/** Returns true when the email has text, one `@`, and a dot inside the part after the `@`. */
function isValidEmail(email) {
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '') return false;
  const dot = domain.indexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

/** Returns the error codes of a profile. An empty list means the profile is valid. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(String(profile.email ?? ''))) errors.push('email-invalid');
  return errors;
}
