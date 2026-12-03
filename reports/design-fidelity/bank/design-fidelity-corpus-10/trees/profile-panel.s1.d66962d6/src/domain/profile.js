/** The profile rules: the initials of a name and the checks of a profile. */

/** Returns the initials of a name: the first letter of the first word and of the last word, in upper case. */
export function initials(name) {
  const words = String(name).trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return `${first}${last}`.toUpperCase();
}

/** Returns true when the email has text, one `@`, and a dot inside the part after the `@`. */
function isValidEmail(email) {
  const text = String(email ?? '');
  const parts = text.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '' || domain === '') return false;
  const dot = domain.indexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

/** Returns the error codes of a profile. A valid profile gives an empty list. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(profile.email)) errors.push('email-invalid');
  return errors;
}
