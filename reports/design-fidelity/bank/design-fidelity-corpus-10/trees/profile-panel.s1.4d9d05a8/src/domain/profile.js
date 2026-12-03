/** The profile rules. They read no store and hold no state. */

/** Returns the initials of a name: the first letter of the first word and of the last word, in upper case. */
export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) {
    return '';
  }
  const first = [...words[0]][0];
  if (words.length === 1) {
    return first.toUpperCase();
  }
  const last = [...words[words.length - 1]][0];
  return `${first}${last}`.toUpperCase();
}

/** Returns true when the email has text, one `@`, and a dot with text on both sides in the part after the `@`. */
function isValidEmail(email) {
  const parts = String(email ?? '').split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  return local.trim() !== '' && /^.+\..+$/.test(domain);
}

/** Returns the error codes of a profile. An empty list means the profile is valid. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') {
    errors.push('name-required');
  }
  if (!isValidEmail(profile.email)) {
    errors.push('email-invalid');
  }
  return errors;
}
