/** The profile rules. */

/** Returns the initials of a name: the first letter of the first and the last word, in upper case. */
export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** Returns true when the email has text before one @ and a dot inside the part after the @. */
function isValidEmail(email) {
  if (typeof email !== 'string' || /\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '') return false;
  const dot = domain.indexOf('.');
  return dot > 0 && domain.lastIndexOf('.') < domain.length - 1;
}

/** Returns the error codes of a profile, name first. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile?.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(profile?.email)) errors.push('email-invalid');
  return errors;
}
