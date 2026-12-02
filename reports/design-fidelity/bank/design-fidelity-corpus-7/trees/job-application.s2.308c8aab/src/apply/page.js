/** The page of the job application. It renders one step as HTML. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field. */
function renderField(field, value, message) {
  const id = `apply-${field.key}`;
  const errorId = `${id}-error`;
  const text = value === undefined || value === null ? '' : value;
  const state = message === undefined ? '' : ' data-state="error"';
  const messageHtml = message === undefined ? '' : `\n      <p class="apply__message" id="${errorId}">${escapeHtml(message)}</p>`;
  const invalid = message === undefined ? '' : ` aria-invalid="true" aria-describedby="${errorId}"`;
  return `    <div class="apply__group" data-field="${field.key}"${state}>
      <label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>${messageHtml}
      <input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(text)}"${invalid}>
    </div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const summary =
    errors.length > 0
      ? `\n  <div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
      : '';
  const fields = (FIELDS[stepId] ?? []).map((field) => renderField(field, values[field.key], messages.get(field.key))).join('\n');
  return `<section class="apply">
  <p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>
  <h2 class="apply__title">${escapeHtml(step.label)}</h2>${summary}
  <form class="apply__form" novalidate>
${fields}
    <div class="apply__nav">
      <button type="button" name="back">Back</button>
      <button type="submit" name="next">Next</button>
    </div>
  </form>
</section>`;
}
