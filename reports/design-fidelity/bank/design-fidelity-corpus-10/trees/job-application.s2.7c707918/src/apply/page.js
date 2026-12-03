/** The page of the job application. Each step is one page, and the steps come from STEPS. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one step. Errors show only when `submitted` is true. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map(({ field, message }) => [field, message]));

  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map((e) => e.message) })}</div>`
    : '';

  const groups = (FIELDS[stepId] ?? []).map((spec) => renderField(spec, values, messages.get(spec.field))).join('');

  const nav = '<div class="apply__nav">'
    + '<button type="button" name="back">Back</button>'
    + '<button type="submit" name="next">Next</button>'
    + '</div>';

  return '<section class="apply">'
    + `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`
    + `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`
    + summary
    + `<form class="apply__form" novalidate>${groups}${nav}</form>`
    + '</section>';
}

/** Returns the HTML of one field group. A message marks the group and the input as in error. */
function renderField({ field, label, inputType = 'text', inputMode, multiline = false }, values, message) {
  const id = `apply-${field}`;
  const value = escapeHtml(values[field] ?? '');
  const invalid = message !== undefined;
  const group = invalid
    ? `<div class="apply__group" data-field="${field}" data-state="error">`
    : `<div class="apply__group" data-field="${field}">`;
  const errorAttrs = invalid ? ' aria-invalid="true" aria-describedby="' + id + '-error"' : '';
  const errorText = invalid ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  const labelHtml = `<label class="apply__label" for="${id}">${escapeHtml(label)}</label>`;
  const control = multiline
    ? `<textarea class="apply__input" id="${id}" name="${field}"${errorAttrs}>${value}</textarea>`
    : `<input class="apply__input" id="${id}" name="${field}" type="${inputType}"${inputMode ? ` inputmode="${inputMode}"` : ''} value="${value}"${errorAttrs}>`;
  return `${group}${labelHtml}${errorText}${control}</div>`;
}
