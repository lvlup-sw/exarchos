/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name).split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** The shape of a valid email: text, one at sign, and a dot inside the part after it. */
const EMAIL_PATTERN = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!EMAIL_PATTERN.test(String(profile.email ?? '').trim())) errors.push('email-invalid');
  return errors;
}
