/** The page of the job application. It writes the HTML of one step. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. */
function renderField(field, value, message) {
  const id = `apply-${field.key}`;
  const text = value === undefined || value === null ? '' : String(value);
  const invalid = message !== undefined;
  const state = invalid ? ' data-state="error"' : '';
  const aria = invalid ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const attrs = `class="apply__input" id="${id}" name="${field.key}"`;
  const control =
    field.type === 'textarea'
      ? `<textarea ${attrs}${aria}>${escapeHtml(text)}</textarea>`
      : `<input ${attrs} type="${field.type}" value="${escapeHtml(text)}"${aria}>`;
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const note = invalid ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  return `<div class="apply__group" data-field="${field.key}"${state}>${label}${note}${control}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) return '';
  const source = values ?? {};
  const errors = submitted ? stepErrors(stepId, source) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const progress = `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`;
  const title = `<h2 class="apply__title">${escapeHtml(STEPS[index].label)}</h2>`;
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
      : '';
  const groups = FIELDS[stepId].map((field) => renderField(field, source[field.key], messages.get(field.key))).join('');
  const nav =
    '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>';
  return `<section class="apply">${progress}${title}${summary}<form class="apply__form" novalidate>${groups}${nav}</form></section>`;
}
