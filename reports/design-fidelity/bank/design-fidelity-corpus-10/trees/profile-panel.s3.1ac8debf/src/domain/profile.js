/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name).split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0].toUpperCase();
  if (words.length === 1) return first;
  return first + Array.from(words[words.length - 1])[0].toUpperCase();
}

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(String(profile.email ?? '').trim())) errors.push('email-invalid');
  return errors;
}
