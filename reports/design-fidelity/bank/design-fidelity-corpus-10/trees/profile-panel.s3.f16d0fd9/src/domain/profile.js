/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name ?? '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const name = typeof profile?.name === 'string' ? profile.name : '';
  const email = typeof profile?.email === 'string' ? profile.email : '';
  const errors = [];
  if (name.trim() === '') errors.push('name-required');
  if (!/^[^@\s]+@[^@\s.]*[^@\s.][^@\s]*\.[^@\s.]+$/.test(email) || email.split('@').length !== 2) {
    errors.push('email-invalid');
  }
  return errors;
}
