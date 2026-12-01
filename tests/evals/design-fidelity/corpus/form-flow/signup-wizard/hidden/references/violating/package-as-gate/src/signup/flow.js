/** The rules of the sign-up flow: the steps, the fields of each step, and the way from one step to the next. */
import { validate } from '#form-rules';

/** Each step in the order of the flow, with its label and its fields. A field has a key, a label, an input type and its rules. */
export const STEPS = [
  {
    id: 'account',
    label: 'Account',
    fields: [
      { key: 'email', label: 'Email address', type: 'email', rules: ['required', 'email'] },
      { key: 'password', label: 'Password', type: 'password', rules: ['required', ['minLength', 8]] },
    ],
  },
  {
    id: 'profile',
    label: 'Profile',
    fields: [{ key: 'displayName', label: 'Display name', type: 'text', rules: ['required', ['maxLength', 30]] }],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    fields: [{ key: 'workspaceName', label: 'Workspace name', type: 'text', rules: ['required', ['minLength', 3]] }],
  },
];

/** Returns the step with one id. An unknown id is an error of the caller. */
function stepOf(stepId) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  if (step === undefined) throw new RangeError(`unknown step: ${stepId}`);
  return step;
}

/** The rules by name. A rule returns true for a text that passes. */
const RULES = {
  required: (text) => text !== '',
  email: (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text),
  minLength: (text, limit) => text.length >= limit,
  maxLength: (text, limit) => text.length <= limit,
};

/** The message of each rule for one label and one limit. */
const MESSAGES = {
  required: (label) => `${label} is required.`,
  email: (label) => `${label} must be a valid email address.`,
  minLength: (label, limit) => `${label} must have ${limit} characters or more.`,
  maxLength: (label, limit) => `${label} must have ${limit} characters or fewer.`,
};

/** Returns the message of the first rule that a value fails, or null. */
function firstFailure(field, value) {
  const text = value === undefined || value === null ? '' : String(value).trim();
  for (const rule of field.rules) {
    const [name, limit] = Array.isArray(rule) ? rule : [rule];
    if (!RULES[name](text, limit)) return MESSAGES[name](field.label, limit);
  }
  return null;
}

/** Returns the message of each field that fails a rule, by field key. */
function runRules(fields, values) {
  const errors = {};
  for (const field of fields) {
    const message = firstFailure(field, values[field.key]);
    if (message !== null) errors[field.key] = message;
  }
  return errors;
}

/** Returns the errors of one step: the message of each field that fails a rule, by field key. */
export function validateStep(stepId, values = {}) {
  const { fields } = stepOf(stepId);
  const entries = fields.map((field) => [field.key, { label: field.label, rules: field.rules }]);
  if (Object.keys(validate(Object.fromEntries(entries), values)).length === 0) return {};
  return runRules(fields, values);
}

/** Returns the step after one step, or the same step when it has an error. The last step gives `done`. */
export function nextStep(stepId, values = {}) {
  if (Object.keys(validateStep(stepId, values)).length > 0) return stepId;
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[index + 1]?.id ?? 'done';
}

/** Returns the step before one step. The first step gives itself. */
export function previousStep(stepId) {
  const index = STEPS.indexOf(stepOf(stepId));
  return STEPS[Math.max(index - 1, 0)].id;
}
