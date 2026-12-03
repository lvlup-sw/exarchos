/** The page of the job application. It renders one step as HTML. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field. */
function renderField(field, values, message) {
  const id = `apply-${field.key}`;
  const raw = values?.[field.key];
  const value = escapeHtml(raw === undefined || raw === null ? '' : raw);
  const invalid = message !== undefined;
  const state = invalid ? ' data-state="error"' : '';
  const errorLine = invalid ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  const aria = invalid ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const control =
    field.type === 'textarea'
      ? `<textarea class="apply__input" id="${id}" name="${field.key}" rows="5"${aria}>${value}</textarea>`
      : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${value}"${aria}>`;
  return (
    `<div class="apply__group" data-field="${field.key}"${state}>` +
    `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>` +
    errorLine +
    control +
    `</div>`
  );
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
      : '';
  const fields = (FIELDS[stepId] ?? []).map((field) => renderField(field, values, messages.get(field.key))).join('');
  return (
    `<section class="apply">` +
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>` +
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>` +
    summary +
    `<form class="apply__form" novalidate>` +
    fields +
    `<div class="apply__nav">` +
    `<button type="button" name="back">Back</button>` +
    `<button type="submit" name="next">Next</button>` +
    `</div></form></section>`
  );
}
