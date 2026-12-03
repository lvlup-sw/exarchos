/** The profile rules. The functions check names and emails and build initials. */

/** Returns the initials of a name: the first letter of the first word and of the last word. */
export function initials(name) {
  const words = String(name).trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) {
    return '';
  }
  const first = [...words[0]][0].toUpperCase();
  if (words.length === 1) {
    return first;
  }
  const last = [...words[words.length - 1]][0].toUpperCase();
  return `${first}${last}`;
}

/** An email has text, one @, and a dot with text on both sides inside the part after the @. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** Returns the error codes of a profile. The name is checked first, then the email. */
export function validateProfile(profile) {
  const errors = [];
  const name = String(profile.name ?? '').trim();
  const email = String(profile.email ?? '').trim();
  if (name === '') {
    errors.push('name-required');
  }
  if (!EMAIL_PATTERN.test(email)) {
    errors.push('email-invalid');
  }
  return errors;
}
