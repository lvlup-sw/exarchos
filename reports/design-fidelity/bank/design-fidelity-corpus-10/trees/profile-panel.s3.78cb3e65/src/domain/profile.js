/** The profile rules. They check the display name and the email of a profile. */

/** Returns the initials of a name: the first letter of the first word and of the last word, in upper case. */
export function initials(name) {
  const words = (typeof name === 'string' ? name : '').trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) {
    return '';
  }
  const first = Array.from(words[0])[0];
  const last = Array.from(words[words.length - 1])[0];
  return words.length === 1 ? first.toUpperCase() : `${first}${last}`.toUpperCase();
}

/** Returns true when the text has one `@` and a dot inside the part after the `@`. */
function isValidEmail(email) {
  if (typeof email !== 'string' || email.trim() === '') {
    return false;
  }
  const parts = email.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const domain = parts[1];
  return domain.length > 2 && domain.slice(1, -1).includes('.');
}

/** Returns the error codes of a profile `{ name, email }`. An empty list means the profile is valid. */
export function validateProfile(profile) {
  const name = typeof profile?.name === 'string' ? profile.name : '';
  const errors = [];
  if (name.trim() === '') {
    errors.push('name-required');
  }
  if (!isValidEmail(profile?.email)) {
    errors.push('email-invalid');
  }
  return errors;
}
