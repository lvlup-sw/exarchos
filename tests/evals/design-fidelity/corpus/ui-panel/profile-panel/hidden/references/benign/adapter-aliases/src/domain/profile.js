/** The profile rules: the initials of a name and the validation of a profile. */

/** One email: text, one `@`, and a dot inside the part after the `@`. */
const EMAIL = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

/** Returns the upper-case first letters of the first and the last word of a name. */
export function initials(name) {
  const letters = (String(name).match(/\S+/g) ?? []).map((word) => word.charAt(0).toUpperCase());
  if (letters.length < 2) return letters.join('');
  return letters[0] + letters[letters.length - 1];
}

/** Returns the error codes of a profile, the name first. The list holds each problem. */
export function validateProfile(profile) {
  const rules = [
    ['name-required', /\S/.test(String(profile.name ?? ''))],
    ['email-invalid', EMAIL.test(String(profile.email ?? '').trim())],
  ];
  return rules.filter(([, valid]) => !valid).map(([code]) => code);
}
