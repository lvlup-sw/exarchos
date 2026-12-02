/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name).split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  if (words.length === 1) return first.toUpperCase();
  return (first + Array.from(words[words.length - 1])[0]).toUpperCase();
}

/** Tells if an email has text, one at sign, and a dot inside the part after it. */
function isValidEmail(email) {
  if (/\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '' || domain === '') return false;
  return domain.indexOf('.', 1) !== -1 && !domain.endsWith('.');
}

/** Returns the error codes of a profile. The name comes first. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(String(profile.email ?? '').trim())) errors.push('email-invalid');
  return errors;
}
