/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name ?? '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0][0].toUpperCase();
  return words.length === 1 ? first : first + words[words.length - 1][0].toUpperCase();
}

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  const email = String(profile.email ?? '').trim();
  const parts = email.split('@');
  const domain = parts[1] ?? '';
  const valid =
    parts.length === 2 &&
    parts[0] !== '' &&
    !/\s/.test(email) &&
    /[^.]\.[^.]/.test(domain) &&
    !domain.startsWith('.') &&
    !domain.endsWith('.');
  if (!valid) errors.push('email-invalid');
  return errors;
}
