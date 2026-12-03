/** The page of the job application. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group, with the error state when the field has a message. */
function renderField(field, values, message) {
  const id = `apply-${field.key}`;
  const value = escapeHtml(values?.[field.key] ?? '');
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const error = message === undefined ? '' : `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>`;
  const state = message === undefined ? '' : ' aria-invalid="true"' + ` aria-describedby="${id}-error"`;
  const common = `class="apply__input" id="${id}" name="${field.key}"`;
  const input =
    field.type === 'textarea'
      ? `<textarea ${common}${state}>${value}</textarea>`
      : `<input ${common} type="${field.type}"${field.inputmode ? ` inputmode="${field.inputmode}"` : ''} value="${value}"${state}>`;
  const attrs = message === undefined ? '' : ' data-state="error"';
  return `<div class="apply__group" data-field="${field.key}"${attrs}>${label}${error}${input}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
      : '';
  const groups = (FIELDS[stepId] ?? []).map((field) => renderField(field, values, messages.get(field.key))).join('');
  const nav =
    '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>';
  return (
    `<section class="apply">` +
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>` +
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>` +
    summary +
    `<form class="apply__form" novalidate>${groups}${nav}</form>` +
    `</section>`
  );
}
