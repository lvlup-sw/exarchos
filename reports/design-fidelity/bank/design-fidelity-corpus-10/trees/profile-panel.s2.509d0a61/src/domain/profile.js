/** The profile rules. They check a name and an email without any view or store code. */

/** The text after the `@` of a valid email: a dot with text on both sides. */
const EMAIL_DOMAIN_PATTERN = /^[^.]+(\.[^.]+)+$/;

/** Returns the initials of a name: the first letter of the first word and of the last word, in upper case. */
export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) {
    return '';
  }
  const first = Array.from(words[0])[0];
  const last = Array.from(words[words.length - 1])[0];
  return (words.length === 1 ? first : first + last).toUpperCase();
}

/** Returns the error codes of a profile. An empty list means the profile is valid. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') {
    errors.push('name-required');
  }
  if (!isValidEmail(String(profile.email ?? ''))) {
    errors.push('email-invalid');
  }
  return errors;
}

/** Returns true when the email has text, one `@`, and a dot inside the part after the `@`. */
function isValidEmail(email) {
  const parts = email.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  return local !== '' && EMAIL_DOMAIN_PATTERN.test(domain);
}
