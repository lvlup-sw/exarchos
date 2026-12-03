/** The page of the job application. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. */
function renderField(field, values, error) {
  const id = `apply-${field.key}`;
  const raw = values?.[field.key];
  const value = escapeHtml(raw === undefined || raw === null ? '' : raw);
  const message = error ? `<p class="apply__message" id="${id}-error">${escapeHtml(error.message)}</p>` : '';
  const state = error ? ' data-state="error"' : '';
  const invalid = error ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const control =
    field.type === 'textarea'
      ? `<textarea class="apply__input" id="${id}" name="${field.key}"${invalid}>${value}</textarea>`
      : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${value}"${invalid}>`;
  return (
    `<div class="apply__group" data-field="${field.key}"${state}>` +
    `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>` +
    `${message}${control}</div>`
  );
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const byField = new Map(errors.map((error) => [error.field, error]));
  let summary = '';
  if (errors.length > 0) {
    let list = errorSummary({ messages: errors.map((error) => error.message) });
    for (const error of errors) {
      const text = escapeHtml(error.message);
      list = list.replace(`<li>${text}</li>`, `<li><a href="#apply-${error.field}">${text}</a></li>`);
    }
    summary = `<div class="apply__summary">${list}</div>`;
  }
  const fields = (FIELDS[stepId] ?? []).map((field) => renderField(field, values, byField.get(field.key))).join('');
  return (
    `<section class="apply">` +
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>` +
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>` +
    summary +
    `<form class="apply__form" novalidate>${fields}` +
    `<div class="apply__nav"><button type="button" name="back">Back</button>` +
    `<button type="submit" name="next">Next</button></div></form></section>`
  );
}
