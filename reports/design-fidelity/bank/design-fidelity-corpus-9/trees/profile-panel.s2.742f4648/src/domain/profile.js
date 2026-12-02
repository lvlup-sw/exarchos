/** The profile rules: the initials of a name and the validation of a profile. */

/** Returns the words of a name, without the spaces before, after and between them. */
function words(name) {
  return String(name ?? '').trim().split(/\s+/).filter((word) => word !== '');
}

/** Returns the initials of a name: the first letter of the first word and of the last word, in upper case. */
export function initials(name) {
  const parts = words(name);
  if (parts.length === 0) {
    return '';
  }
  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase();
  }
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

/** Returns true when an email has text, one `@`, and a dot inside the part after the `@`. */
function isValidEmail(email) {
  const text = String(email ?? '').trim();
  const pieces = text.split('@');
  if (pieces.length !== 2) {
    return false;
  }
  const [local, domain] = pieces;
  if (local === '' || /\s/.test(text)) {
    return false;
  }
  const dot = domain.indexOf('.');
  return dot > 0 && domain.lastIndexOf('.') < domain.length - 1;
}

/** Returns the error codes of a profile, the name first. A valid profile gives an empty list. */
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
