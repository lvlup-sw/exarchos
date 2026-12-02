/** The profile rules: the initials of a name and the validation of a profile. */

/** Returns the words of a name, without spaces before, after or between them. */
function words(name) {
  return String(name ?? '').trim().split(/\s+/).filter((word) => word !== '');
}

/** Returns the initials of a name: the first letter of the first and of the last word, in upper case. */
export function initials(name) {
  const parts = words(name);
  if (parts.length === 0) {
    return '';
  }
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return `${first}${last}`.toUpperCase();
}

/** Returns true when an email has text, one at sign, and a dot inside the part after the at sign. */
function isValidEmail(email) {
  const text = String(email ?? '').trim();
  const parts = text.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  if (local === '' || /\s/.test(text)) {
    return false;
  }
  const dot = domain.indexOf('.');
  return dot > 0 && domain.lastIndexOf('.') < domain.length - 1;
}

/** Returns all the error codes of a profile in one list, the name first. */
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
