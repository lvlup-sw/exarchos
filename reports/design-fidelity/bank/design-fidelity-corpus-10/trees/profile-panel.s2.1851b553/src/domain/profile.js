/** The profile rules. They hold no state and read no store. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** Returns true when the email has text, one at sign, and a dot with text on both sides in the domain. */
function isValidEmail(email) {
  const text = String(email ?? '').trim();
  if (/\s/.test(text)) return false;
  const parts = text.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local === '') return false;
  const labels = domain.split('.');
  return labels.length >= 2 && labels.every((label) => label !== '');
}

/** Returns the error codes of a profile, the name code first. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(profile.email)) errors.push('email-invalid');
  return errors;
}
