/** The profile rules: the initials of a name and the validation of a profile. */

/** Returns the words of a name. Spaces before, after and between the words are ignored. */
function words(name) {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter((word) => word !== '');
}

/** Returns the first letter of a word in upper case. */
function firstLetter(word) {
  return Array.from(word)[0].toUpperCase();
}

/**
 * Returns the initials of a name in upper case.
 * The initials are the first letter of the first word and the first letter of the last word.
 * A name of one word gives one letter. A name without words gives an empty string.
 */
export function initials(name) {
  const parts = words(name);
  if (parts.length === 0) {
    return '';
  }
  if (parts.length === 1) {
    return firstLetter(parts[0]);
  }
  return firstLetter(parts[0]) + firstLetter(parts[parts.length - 1]);
}

/**
 * Tells if an email is valid.
 * A valid email has text before one `@` and a dot inside the part after the `@`.
 */
function isValidEmail(email) {
  const parts = String(email ?? '').split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  return local.trim() !== '' && domain.slice(1, -1).includes('.');
}

/**
 * Returns the error codes of a profile `{ name, email }`.
 * One call reports each problem, the name first. A valid profile gives an empty list.
 */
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
