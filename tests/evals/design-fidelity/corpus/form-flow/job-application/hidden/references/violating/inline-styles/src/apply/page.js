/** The page of the job application. It writes the HTML of one step, and the page carries its styles. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';

import { FIELDS, stepErrors } from './form.js';

/** The styles of the page. The page writes them in a `style` element. */
const PAGE_STYLES = `
.apply {
  display: flex;
  flex-direction: column;
  row-gap: var(--sp-400);
  max-width: var(--page-width);
  padding: var(--sp-800);
  color: var(--tone-text);
  background-color: var(--tone-page);
  font-size: var(--font-body);
}
.apply__progress {
  margin: 0;
  color: var(--tone-secondary);
  font-size: var(--font-small);
}
.apply__title {
  margin: 0;
  font-size: var(--font-heading);
  font-weight: var(--weight-bold);
}
.apply__form {
  display: flex;
  flex-direction: column;
  row-gap: var(--sp-600);
}
.apply__group {
  display: flex;
  flex-direction: column;
  row-gap: var(--sp-200);
}
.apply__group[data-state="error"] {
  padding-left: var(--sp-300);
  border-left: var(--line-heavy) solid var(--tone-error);
}
.apply__label {
  font-weight: var(--weight-bold);
}
.apply__message {
  margin: 0;
  color: var(--tone-error);
  font-weight: var(--weight-bold);
}
.apply__input {
  padding: var(--sp-200) var(--sp-300);
  border: var(--line-thin) solid var(--tone-border);
  border-radius: var(--corner);
  font-size: var(--font-body);
}
.apply__input[aria-invalid="true"] {
  border-color: var(--tone-error);
}
.apply__nav {
  display: flex;
  flex-direction: row;
  column-gap: var(--sp-300);
  row-gap: var(--sp-300);
}
.apply__nav button {
  padding: var(--sp-200) var(--sp-400);
  border: var(--line-thin) solid var(--tone-border);
  border-radius: var(--corner);
  color: var(--tone-text);
  background-color: var(--tone-page);
  font-size: var(--font-body);
}
.apply__nav button[name="next"] {
  border-color: var(--tone-action);
  color: var(--tone-on-action);
  background-color: var(--tone-action);
}
@media (max-width: 480px) {
  .apply {
    padding: var(--sp-400);
  }
  .apply__nav {
    flex-direction: column;
  }
}
`;

/** Returns one field group: the label, the message of a field with an error, and the input. */
function groupHtml(field, value, message) {
  const id = `apply-${field.key}`;
  const failed = message !== undefined;
  const state = failed ? ' data-state="error"' : '';
  const invalid = failed ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const note = failed ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const input = `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value ?? '')}"${invalid}>`;
  return `<div class="apply__group" data-field="${field.key}"${state}>${label}${note}${input}</div>`;
}

/** Returns the HTML of one step. A step that was submitted shows its problem list and the error state of each field that fails. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const position = STEPS.findIndex((step) => step.id === stepId);
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messageOf = (key) => errors.find((error) => error.field === key)?.message;
  const groups = (FIELDS[stepId] ?? []).map((field) => groupHtml(field, values[field.key], messageOf(field.key)));
  const summary = errors.length === 0 ? '' : `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`;
  return [
    `<style>${PAGE_STYLES}</style>`,
    '<section class="apply">',
    `<p class="apply__progress">Step ${position + 1} of ${STEPS.length}</p>`,
    `<h2 class="apply__title">${escapeHtml(STEPS[position].label)}</h2>`,
    summary,
    '<form class="apply__form" novalidate>',
    groups.join(''),
    '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>',
    '</form>',
    '</section>',
  ].join('');
}
