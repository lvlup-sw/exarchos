/** The page of the job application. It writes the HTML of one step. */
import { escapeHtml, errorSummary } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. */
function renderField(field, values, error) {
  const id = `apply-${field.key}`;
  const value = escapeHtml(values?.[field.key] ?? '');
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const message = error ? `<p class="apply__message" id="${id}-error">${escapeHtml(error)}</p>` : '';
  const state = error ? ' aria-invalid="true" aria-describedby="' + id + '-error"' : '';
  const input =
    field.type === 'textarea'
      ? `<textarea class="apply__input" id="${id}" name="${field.key}" rows="5"${state}>${value}</textarea>`
      : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${value}"${state}>`;
  const groupState = error ? ' data-state="error"' : '';
  return `<div class="apply__group" data-field="${field.key}"${groupState}>${label}${message}${input}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new Error(`Unknown step: ${stepId}`);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const byField = new Map(errors.map((error) => [error.field, error.message]));
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
      : '';
  const fields = (FIELDS[stepId] ?? []).map((field) => renderField(field, values, byField.get(field.key))).join('');
  const back = index === 0 ? '<button type="button" name="back" disabled>Back</button>' : '<button type="button" name="back">Back</button>';
  return (
    `<section class="apply">` +
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>` +
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>` +
    summary +
    `<form class="apply__form" novalidate>${fields}` +
    `<div class="apply__nav">${back}<button type="submit" name="next">Next</button></div>` +
    `</form></section>`
  );
}
