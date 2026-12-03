/** The profile rules. */

/** Returns the text of a value, or an empty string when the value is not a string. */
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

/** Returns the initials of a name. */
export function initials(name) {
  const words = textOf(name).split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  if (words.length === 1) return first.toUpperCase();
  return (first + Array.from(words[words.length - 1])[0]).toUpperCase();
}

/** Returns true when the email has text, one at sign, and a dot inside the part after it. */
function isValidEmail(email) {
  const parts = email.split('@');
  if (parts.length !== 2 || parts[0] === '' || /\s/.test(email)) return false;
  const domain = parts[1];
  return domain.indexOf('.', 1) !== -1 && !domain.endsWith('.');
}

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const source = profile ?? {};
  const errors = [];
  if (textOf(source.name).trim() === '') errors.push('name-required');
  if (!isValidEmail(textOf(source.email).trim())) errors.push('email-invalid');
  return errors;
}
