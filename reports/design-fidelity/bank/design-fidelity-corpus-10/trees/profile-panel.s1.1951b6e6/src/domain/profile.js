/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name).split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = (word) => Array.from(word)[0].toUpperCase();
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1]);
}

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  const parts = String(profile.email ?? '').split('@');
  const domain = parts[1] ?? '';
  const valid = parts.length === 2 && parts[0] !== '' && /^[^.]+(\.[^.]+)+$/.test(domain);
  if (!valid) errors.push('email-invalid');
  return errors;
}
