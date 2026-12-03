/** The profile rules: the initials of a name and the error codes of a profile. */

/** Returns the words of a text. A missing text gives no words. */
function words(text) {
  return String(text ?? '').trim().split(/\s+/).filter((word) => word !== '');
}

/**
 * Returns the initials of a name: the first character of the first word and of the last word, in upper case.
 * A hyphenated word counts as one word. A name with no words gives an empty text.
 */
export function initials(name) {
  const parts = words(name);
  if (parts.length === 0) {
    return '';
  }
  const first = Array.from(parts[0])[0];
  if (parts.length === 1) {
    return first.toUpperCase();
  }
  const last = Array.from(parts[parts.length - 1])[0];
  return `${first}${last}`.toUpperCase();
}

/**
 * Returns true when the email has text before one `@`, no spaces, and a dot inside the part after the `@`.
 * A dot at the start or the end of that part does not count.
 */
function isValidEmail(email) {
  if (typeof email !== 'string' || /\s/.test(email)) {
    return false;
  }
  const parts = email.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  const dot = domain.indexOf('.');
  return local !== '' && dot > 0 && !domain.endsWith('.');
}

/** Returns the error codes of a profile, name first. A valid profile gives an empty list. */
export function validateProfile(profile) {
  const errors = [];
  if (words(profile?.name).length === 0) {
    errors.push('name-required');
  }
  if (!isValidEmail(profile?.email)) {
    errors.push('email-invalid');
  }
  return errors;
}
