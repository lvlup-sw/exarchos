/** The page of the job application. It writes the HTML of one step. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { stepErrors, stepFields } from './form.js';

/** Returns the HTML of one field group, with the error state when the message is not null. */
function renderField(field, value, message) {
  const id = `apply-${field.key}`;
  const text = value === undefined || value === null ? '' : String(value);
  const errorId = `${id}-error`;
  const invalid = message ? ` aria-invalid="true" aria-describedby="${errorId}"` : '';
  const state = message ? ' data-state="error"' : '';
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const note = message ? `<p class="apply__message" id="${errorId}">${escapeHtml(message)}</p>` : '';
  const input =
    field.type === 'textarea'
      ? `<textarea class="apply__input" id="${id}" name="${field.key}" rows="5"${invalid}>${escapeHtml(text)}</textarea>`
      : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}"${field.inputmode ? ` inputmode="${field.inputmode}"` : ''} value="${escapeHtml(text)}"${invalid}>`;
  return `<div class="apply__group" data-field="${field.key}"${state}>${label}${note}${input}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex(({ id }) => id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map(({ field, message }) => [field, message]));
  const summary = errors.length
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map(({ message }) => message) })}</div>`
    : '';
  const fields = stepFields(stepId)
    .map((field) => renderField(field, values[field.key], messages.get(field.key) ?? null))
    .join('');
  return [
    '<section class="apply">',
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`,
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`,
    summary,
    '<form class="apply__form" novalidate>',
    fields,
    '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>',
    '</form>',
    '</section>',
  ].join('');
}
