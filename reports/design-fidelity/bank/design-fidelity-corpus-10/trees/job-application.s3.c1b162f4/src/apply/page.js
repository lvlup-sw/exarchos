/** The page of the job application. Each step is one page. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { fieldsOf, stepErrors } from './form.js';

/** Returns the HTML of one field group, with its error state when it has an error. */
function renderField(field, values, errors) {
  const error = errors.find((item) => item.field === field.key);
  const id = `apply-${field.key}`;
  const value = escapeHtml(values[field.key] ?? '');
  if (error === undefined) {
    return `<div class="apply__group" data-field="${field.key}">`
      + `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`
      + renderInput(field, id, value, false)
      + `</div>`;
  }
  const messageId = `${id}-error`;
  return `<div class="apply__group" data-field="${field.key}" data-state="error">`
    + `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`
    + `<p class="apply__message" id="${messageId}">${escapeHtml(error.message)}</p>`
    + renderInput(field, id, value, true)
    + `</div>`;
}

/** Returns the HTML of the input of a field. An input in error has `aria-invalid`. */
function renderInput(field, id, value, invalid) {
  const state = invalid ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  if (field.key === 'note') {
    return `<textarea class="apply__input" id="${id}" name="${field.key}"${state}>${value}</textarea>`;
  }
  const type = field.key === 'email' ? 'email' : 'text';
  return `<input class="apply__input" id="${id}" name="${field.key}" type="${type}" value="${value}"${state}>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const fields = fieldsOf(stepId);
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const progress = `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`;
  const title = `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`;
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
    : '';
  const groups = fields.map((field) => renderField(field, values, errors)).join('');
  const nav = `<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>`;
  return `<section class="apply">${progress}${title}${summary}<form class="apply__form" novalidate>${groups}${nav}</form></section>`;
}
