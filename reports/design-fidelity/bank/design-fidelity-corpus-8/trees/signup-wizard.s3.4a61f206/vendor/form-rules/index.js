/**
 * A small validation package. `validate` runs the rules of each field of a schema.
 * It returns the message of the first rule that fails for each field.
 * A product can add a rule to `rules` and can replace a text of `messages`.
 */

/** Returns the text of a value with no space at its two ends. An absent value gives an empty text. */
function textOf(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

/** The rules by name. A rule gets the value and one option, and it returns true for a value that passes. */
export const rules = {
  required: (value) => textOf(value) !== '',
  email: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(textOf(value)),
  minLength: (value, limit) => textOf(value).length >= limit,
  maxLength: (value, limit) => textOf(value).length <= limit,
};

/** The message of each rule. `{label}` is the label of the field, and `{limit}` is the option of the rule. */
export const messages = {
  required: '{label} is required.',
  email: '{label} must be a valid email address.',
  minLength: '{label} must have {limit} characters or more.',
  maxLength: '{label} must have {limit} characters or fewer.',
};

/**
 * Returns the message of each field that fails a rule, by field key. A schema entry is
 * `{ label, rules }`. A rule is a name, or a list of a name and one option.
 */
export function validate(schema, values) {
  const errors = {};
  for (const [key, field] of Object.entries(schema)) {
    for (const rule of field.rules) {
      const [name, limit] = Array.isArray(rule) ? rule : [rule];
      if (rules[name](values[key], limit)) continue;
      errors[key] = messages[name].replace('{label}', field.label).replace('{limit}', String(limit));
      break;
    }
  }
  return errors;
}
