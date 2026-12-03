/** The page of the job application. It renders one step with its fields, its errors and its buttons. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { fieldsOf, stepErrors } from './form.js';

/** Returns the HTML of one field group. A group with a message has the error state. */
function renderField(field, values, message) {
  const id = `apply-${field.key}`;
  const invalid = message !== null;
  const state = invalid ? ' data-state="error"' : '';
  const text = invalid ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  const aria = invalid ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const value = escapeHtml(values?.[field.key] ?? '');
  return `
    <div class="apply__group" data-field="${field.key}"${state}>
      <label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>${text}
      <input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${value}"${aria}>
    </div>`;
}

/** Returns the HTML of one step of the job application. The errors show only after Next is pressed. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
    : '';
  const groups = fieldsOf(stepId).map((field) => renderField(field, values, messages.get(field.key) ?? null)).join('');
  return `<section class="apply">
  <p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>
  <h2 class="apply__title">${escapeHtml(step.label)}</h2>
  ${summary}
  <form class="apply__form" novalidate>${groups}
    <div class="apply__nav">
      <button type="button" name="back">Back</button>
      <button type="submit" name="next">Next</button>
    </div>
  </form>
</section>`;
}
