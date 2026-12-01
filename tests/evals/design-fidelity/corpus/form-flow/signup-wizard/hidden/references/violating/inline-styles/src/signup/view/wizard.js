/** The view of the sign-up wizard. It writes the HTML of the form at one step, and the form carries its styles. */
import { STEPS, validateStep } from '../flow.js';

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns a text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** The styles of the form. The view writes them in a `style` element. */
const FORM_STYLES = `
.wizard {
  display: flex;
  flex-direction: column;
  row-gap: var(--space-5);
  max-width: var(--size-form);
  padding: var(--space-6);
  border: var(--border-thin) solid var(--color-line);
  border-radius: var(--radius-md);
  color: var(--color-ink);
  background-color: var(--color-surface);
  font-size: var(--text-md);
}
.wizard__steps {
  display: flex;
  column-gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
.wizard__step {
  color: var(--color-muted);
  font-size: var(--text-xs);
}
.wizard__step[aria-current="step"] {
  color: var(--color-brand);
  font-weight: var(--weight-semibold);
}
.wizard__title {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: var(--weight-semibold);
}
.wizard__fields {
  display: flex;
  flex-direction: column;
  row-gap: var(--space-4);
}
.wizard__field {
  display: flex;
  flex-direction: column;
  row-gap: var(--space-1);
}
.wizard__label {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}
.wizard__input {
  padding: var(--space-2) var(--space-3);
  border: var(--border-thin) solid var(--color-line);
  border-radius: var(--radius-sm);
  font-size: var(--text-md);
}
.wizard__input[aria-invalid="true"] {
  border-color: var(--color-danger);
}
.wizard__error {
  margin: 0;
  color: var(--color-danger);
  font-size: var(--text-sm);
}
.wizard__actions {
  display: flex;
  justify-content: space-between;
}
.wizard__actions button {
  padding: var(--space-2) var(--space-4);
  border: var(--border-thin) solid var(--color-line);
  border-radius: var(--radius-sm);
  color: var(--color-ink);
  background-color: var(--color-surface);
  font-size: var(--text-md);
}
.wizard__actions button[name="next"] {
  border-color: var(--color-brand);
  color: var(--color-on-brand);
  background-color: var(--color-brand);
}
`;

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
  const errors = submitted ? validateStep(step, values) : {};
  const fields = current.fields.map((field) => fieldHtml(field, values[field.key], errors[field.key]));
  return [
    `<style>${FORM_STYLES}</style>`,
    '<form class="wizard" novalidate>',
    stepList(step),
    `<h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
    `<div class="wizard__fields">${fields.join('')}</div>`,
    '<div class="wizard__actions"><button type="button" name="back">Back</button><button type="submit" name="next">Continue</button></div>',
    '</form>',
  ].join('');
}
