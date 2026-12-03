/** The page of the job application. It writes the HTML of one step. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. Step pages and the change view share it. */
export function renderField(field, values, error) {
  const id = `apply-${field.key}`;
  const raw = values?.[field.key];
  const value = raw === undefined || raw === null ? '' : escapeHtml(raw);
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const message = error ? `<p class="apply__message" id="${id}-error">${escapeHtml(error.message)}</p>` : '';
  const state = error ? ' aria-invalid="true"' + ` aria-describedby="${id}-error"` : '';
  const mode = field.inputmode ? ` inputmode="${field.inputmode}"` : '';
  const control =
    field.type === 'textarea'
      ? `<textarea class="apply__input" id="${id}" name="${field.key}"${state}>${value}</textarea>`
      : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}"${mode} value="${value}"${state}>`;
  const groupState = error ? ' data-state="error"' : '';
  return `<div class="apply__group" data-field="${field.key}"${groupState}>${label}${message}${control}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const byField = new Map(errors.map((error) => [error.field, error]));
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
      : '';
  const fields = (FIELDS[stepId] ?? []).map((field) => renderField(field, values, byField.get(field.key))).join('');
  return (
    `<section class="apply">` +
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>` +
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>` +
    summary +
    `<form class="apply__form" novalidate>${fields}` +
    `<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>` +
    `</form></section>`
  );
}

/** Returns the HTML of the view that changes one answer. `submitted` is true after the person pressed Save. */
export function renderChangeAnswer({ stepId, fieldKey, values, submitted }) {
  const step = STEPS.find((item) => item.id === stepId);
  const field = (FIELDS[stepId] ?? []).find((item) => item.key === fieldKey);
  if (!step || !field) return '';
  const error = submitted ? stepErrors(stepId, values).find((item) => item.field === fieldKey) : undefined;
  const summary = error ? `<div class="apply__summary">${errorSummary({ messages: [error.message] })}</div>` : '';
  return (
    `<section class="apply">` +
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>` +
    summary +
    `<form class="apply__form" novalidate>${renderField(field, values, error)}` +
    `<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="save">Save</button></div>` +
    `</form></section>`
  );
}
