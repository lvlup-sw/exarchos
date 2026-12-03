/** The page of the job application. It renders one step as HTML. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, fieldError, stepErrors } from './form.js';

/** Returns the HTML of one field group. */
function renderField(field, values, error) {
  const id = `apply-${field.key}`;
  const raw = values?.[field.key];
  const value = escapeHtml(raw === undefined || raw === null ? '' : raw);
  const errorId = `${id}-error`;
  const invalid = error ? ` aria-invalid="true" aria-describedby="${errorId}"` : '';
  const state = error ? ' data-state="error"' : '';
  const message = error ? `<p class="apply__message" id="${errorId}">${escapeHtml(error.message)}</p>` : '';
  const input =
    field.type === 'textarea'
      ? `<textarea class="apply__input" id="${id}" name="${field.key}" rows="4"${invalid}>${value}</textarea>`
      : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}"${
          field.inputmode ? ` inputmode="${field.inputmode}"` : ''
        } value="${value}"${invalid}>`;
  return `<div class="apply__group" data-field="${field.key}"${state}>
      <label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>
      ${message}
      ${input}
    </div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  const errors = submitted ? stepErrors(stepId, values) : [];
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((e) => e.message) })}</div>`
      : '';
  const fields = FIELDS[stepId].map((field) =>
    renderField(
      field,
      values,
      errors.find((e) => e.field === field.key),
    ),
  );
  const back = index === 0 ? ' disabled' : '';
  return `<section class="apply">
  <p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>
  <h2 class="apply__title">${escapeHtml(STEPS[index].label)}</h2>
  ${summary}
  <form class="apply__form" novalidate>
    ${fields.join('\n    ')}
    <div class="apply__nav">
      <button type="button" name="back"${back}>Back</button>
      <button type="submit" name="next">Next</button>
    </div>
  </form>
</section>`;
}

/** Returns the HTML of one field on its own, with its step as the title. */
export function renderChange({ stepId, fieldKey, values, submitted }) {
  const step = STEPS.find((item) => item.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  const field = (FIELDS[stepId] ?? []).find((item) => item.key === fieldKey);
  if (!field) throw new Error(`Unknown field: ${fieldKey}`);
  const error = submitted ? fieldError(stepId, fieldKey, values) : null;
  const summary = error
    ? `<div class="apply__summary">${errorSummary({ messages: [error.message] })}</div>`
    : '';
  return `<section class="apply">
  <h2 class="apply__title">${escapeHtml(step.label)}</h2>
  ${summary}
  <form class="apply__form" novalidate>
    ${renderField(field, values, error)}
    <div class="apply__nav">
      <button type="button" name="back">Back</button>
      <button type="submit" name="save">Save</button>
    </div>
  </form>
</section>`;
}
