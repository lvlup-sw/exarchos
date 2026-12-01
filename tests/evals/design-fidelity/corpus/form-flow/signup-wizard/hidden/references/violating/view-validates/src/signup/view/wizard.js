/** The view of the sign-up wizard. It writes the HTML of the form at one step. */
import { validate } from '#form-rules';

/** Each step in the order of the flow, with its label and its fields. */
const STEPS = [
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

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns a text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the step list. The current step carries `aria-current`. */
function stepList(current) {
  const items = STEPS.map((step) => {
    const mark = step.id === current ? ' aria-current="step"' : '';
    return `<li class="wizard__step" data-step="${step.id}"${mark}>${escapeHtml(step.label)}</li>`;
  });
  return `<ol class="wizard__steps">${items.join('')}</ol>`;
}

/** Returns one field: the label, the input and, for a field with an error, the message. */
function fieldHtml(field, value, message) {
  const id = `signup-${field.key}`;
  const state = message === undefined ? '' : ` aria-invalid="true" aria-describedby="${id}-error"`;
  const error = message === undefined ? '' : `<p class="wizard__error" id="${id}-error">${escapeHtml(message)}</p>`;
  const label = `<label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const input = `<input class="wizard__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value ?? '')}"${state}>`;
  return `<div class="wizard__field">${label}${input}${error}</div>`;
}

/** Returns the HTML of the form at one step. A step that was submitted shows the error of each field that fails. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((candidate) => candidate.id === step);
  const schema = Object.fromEntries(current.fields.map((field) => [field.key, { label: field.label, rules: field.rules }]));
  const errors = submitted ? validate(schema, values) : {};
  const fields = current.fields.map((field) => fieldHtml(field, values[field.key], errors[field.key]));
  return [
    '<form class="wizard" novalidate>',
    stepList(step),
    `<h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
    `<div class="wizard__fields">${fields.join('')}</div>`,
    '<div class="wizard__actions"><button type="button" name="back">Back</button><button type="submit" name="next">Continue</button></div>',
    '</form>',
  ].join('');
}
