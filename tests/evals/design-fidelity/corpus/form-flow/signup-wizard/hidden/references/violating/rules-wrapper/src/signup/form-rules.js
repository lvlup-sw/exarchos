/** The form rules of the sign-up flow. `validate` takes a schema and the values, and it returns the messages. */

/** The rules by name. A rule returns true for a text that passes. */
const RULES = {
  required: (text) => text !== '',
  email: (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text),
  minLength: (text, limit) => text.length >= limit,
  maxLength: (text, limit) => text.length <= limit,
};

/** The message of each rule. */
const MESSAGES = {
  required: '{label} is required.',
  email: '{label} must be a valid email address.',
  minLength: '{label} must have {limit} characters or more.',
  maxLength: '{label} must have {limit} characters or fewer.',
};

/** Returns the message of each field that fails a rule, by field key. */
export function validate(schema, values) {
  const errors = {};
  for (const [key, field] of Object.entries(schema)) {
    const text = values[key] === undefined || values[key] === null ? '' : String(values[key]).trim();
    for (const rule of field.rules) {
      const [name, limit] = Array.isArray(rule) ? rule : [rule];
      if (RULES[name](text, limit)) continue;
      errors[key] = MESSAGES[name].replace('{label}', field.label).replace('{limit}', String(limit));
      break;
    }
  }
  return errors;
}
