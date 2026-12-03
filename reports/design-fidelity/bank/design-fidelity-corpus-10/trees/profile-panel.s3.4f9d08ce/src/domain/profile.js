/** The profile rules. The functions check names and emails without reading any store. */

/** Returns the initials of a name: the first letter of the first word and of the last word, in upper case. */
export function initials(name) {
  const words = String(name).trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) {
    return '';
  }
  const first = Array.from(words[0])[0];
  if (words.length === 1) {
    return first.toUpperCase();
  }
  const last = Array.from(words[words.length - 1])[0];
  return `${first}${last}`.toUpperCase();
}

/** Returns true when the email has text, one at sign, and a dot inside the part after the at sign. */
function isValidEmail(email) {
  return /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(String(email));
}

/** Returns the error codes of a profile. An empty list means the profile is valid. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') {
    errors.push('name-required');
  }
  if (!isValidEmail(profile.email ?? '')) {
    errors.push('email-invalid');
  }
  return errors;
}
