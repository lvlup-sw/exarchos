/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name).split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  if (words.length === 1) return first.toUpperCase();
  const last = Array.from(words[words.length - 1])[0];
  return (first + last).toUpperCase();
}

/** Returns true when the email has text, one at sign, and a dot inside the part after it. */
function isValidEmail(email) {
  const parts = String(email).trim().split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '' || /\s/.test(local) || /\s/.test(domain)) return false;
  const dot = domain.indexOf('.');
  return dot > 0 && domain.lastIndexOf('.') < domain.length - 1;
}

/** Returns the error codes of a profile. The name comes first. Each problem shows in one call. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(profile.email ?? '')) errors.push('email-invalid');
  return errors;
}
