/** The page of the job application. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. */
function renderField(field, values, error) {
  const id = `apply-${field.key}`;
  const value = values?.[field.key] ?? '';
  const mode = field.inputmode ? ` inputmode="${field.inputmode}"` : '';
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const message = error ? `<p class="apply__message" id="${id}-error">${escapeHtml(error.message)}</p>` : '';
  const state = error ? ' aria-invalid="true"' + ` aria-describedby="${id}-error"` : '';
  const input = `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}"${mode} value="${escapeHtml(value)}"${state}>`;
  const groupState = error ? ' data-state="error"' : '';
  return `<div class="apply__group" data-field="${field.key}"${groupState}>${label}${message}${input}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const summary = errors.length > 0 ? errorSummary({ messages: errors.map((error) => error.message) }) : '';
  const fields = (FIELDS[stepId] ?? [])
    .map((field) => renderField(field, values, errors.find((error) => error.field === field.key)))
    .join('');
  return [
    '<section class="apply">',
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`,
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`,
    summary ? `<div class="apply__summary">${summary}</div>` : '',
    `<form class="apply__form" novalidate>${fields}`,
    '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>',
    '</form>',
    '</section>',
  ].join('');
}
