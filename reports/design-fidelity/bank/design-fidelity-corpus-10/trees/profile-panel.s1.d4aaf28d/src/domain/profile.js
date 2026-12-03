/** The profile rules. */

/** Returns the initials of a name. */
export function initials(name) {
  const words = String(name).split(/\s+/).filter((word) => word !== '');
  const letters = [];
  for (const word of [words[0], words.length > 1 ? words[words.length - 1] : undefined]) {
    if (word === undefined) continue;
    const letter = [...word].find((character) => /\p{L}/u.test(character));
    if (letter !== undefined) letters.push(letter.toUpperCase());
  }
  return letters.join('');
}

/** Returns true when the email has one at sign and a dot inside the part after it. */
function isValidEmail(email) {
  if (/\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2 || parts[0] === '') return false;
  const domain = parts[1];
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
}

/** Returns the error codes of a profile. */
export function validateProfile(profile) {
  const errors = [];
  if (String(profile.name ?? '').trim() === '') errors.push('name-required');
  if (!isValidEmail(String(profile.email ?? ''))) errors.push('email-invalid');
  return errors;
}
