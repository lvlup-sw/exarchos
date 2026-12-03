/** The profile rules. They hold no state and read no store. */

/** Returns the initials of a name: the first letters of the first and last word, in upper case. */
export function initials(name) {
  const words = String(name ?? '').split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '';
  const first = Array.from(words[0])[0];
  if (words.length === 1) return first.toUpperCase();
  const last = Array.from(words[words.length - 1])[0];
  return (first + last).toUpperCase();
}

/** Returns true when the email has text, one at sign, and a dot inside the part after it. */
function isValidEmail(email) {
  if (/\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '' || domain === '') return false;
  const dot = domain.indexOf('.');
  return dot > 0 && !domain.endsWith('.') && !domain.includes('..');
}

/** Returns the error codes of a profile. The name code comes before the email code. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile?.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(String(profile?.email ?? ''))) errors.push('email-invalid');
  return errors;
}
