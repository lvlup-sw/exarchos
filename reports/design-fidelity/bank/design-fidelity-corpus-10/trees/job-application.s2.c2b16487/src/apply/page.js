/** The page of the job application. Each step is one page, and its fields come from the field table. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field: its group, its label, its message when it has an error, and its input. */
function renderField(field, values, message) {
  const id = `apply-${field.key}`;
  const current = escapeHtml(values[field.key] ?? '');
  const hasError = message !== undefined;
  const groupState = hasError ? ' data-state="error"' : '';
  const messageHtml = hasError ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  const invalid = hasError ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const control =
    field.input === 'textarea'
      ? `<textarea class="apply__input" id="${id}" name="${field.key}" rows="5"${invalid}>${current}</textarea>`
      : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.input}" value="${current}"${invalid}>`;
  return `<div class="apply__group" data-field="${field.key}"${groupState}>`
    + `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`
    + `${messageHtml}${control}</div>`;
}

/** Returns the HTML of one step. The problem list and the error states show only when `submitted` is true. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new RangeError(`unknown step: ${stepId}`);
  const step = STEPS[index];
  const current = values ?? {};
  const errors = submitted ? stepErrors(stepId, current) : [];
  const summary = errors.length > 0 ? errorSummary({ messages: errors.map(({ message }) => message) }) : '';
  const fields = FIELDS.filter((field) => field.step === stepId).map((field) => {
    const error = errors.find((item) => item.field === field.key);
    return renderField(field, current, error?.message);
  });
  return `<section class="apply">`
    + `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`
    + `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`
    + `<div class="apply__summary">${summary}</div>`
    + `<form class="apply__form" novalidate>${fields.join('')}`
    + `<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>`
    + `</form></section>`;
}
