/** The page of the job application. It writes the HTML of one step. */
import { errorSummary, escapeHtml } from '#input-check';

import { FIELDS, stepErrors } from './form.js';

/** Each step in the order of the form, with its id and its label. */
const STEPS = [
  { id: 'about', label: 'About you' },
  { id: 'experience', label: 'Experience' },
  { id: 'message', label: 'Your message' },
];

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
