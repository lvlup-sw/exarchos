/** The page of the job application. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { fieldsOf } from './fields.js';
import { stepErrors } from './form.js';

/** Returns the HTML of the control of one field. */
function control(field, value, message) {
  const id = `apply-${field.key}`;
  const attrs = [`class="apply__input"`, `id="${id}"`, `name="${field.key}"`];
  if (message !== null) attrs.push('aria-invalid="true"', `aria-describedby="${id}-error"`);
  const text = escapeHtml(value === undefined || value === null ? '' : value);
  if (field.type === 'textarea') return `<textarea ${attrs.join(' ')}>${text}</textarea>`;
  const typed = [...attrs.slice(0, 3), `type="${field.type}"`];
  if (field.inputmode) typed.push(`inputmode="${field.inputmode}"`);
  typed.push(`value="${text}"`, ...attrs.slice(3));
  return `<input ${typed.join(' ')}>`;
}

/** Returns the HTML of one field group. */
function group(field, value, message) {
  const id = `apply-${field.key}`;
  const state = message !== null ? ' data-state="error"' : '';
  const error = message !== null ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  return (
    `<div class="apply__group" data-field="${field.key}"${state}>` +
    `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>` +
    error +
    control(field, value, message) +
    `</div>`
  );
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex(({ id }) => id === stepId);
  if (index === -1) throw new Error(`Unknown step: ${stepId}`);
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messageOf = new Map(errors.map(({ field, message }) => [field, message]));
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map(({ message }) => message) })}</div>`
    : '';
  const groups = fieldsOf(stepId)
    .map((field) => group(field, values?.[field.key], messageOf.get(field.key) ?? null))
    .join('');
  return (
    `<section class="apply">` +
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>` +
    `<h2 class="apply__title">${escapeHtml(STEPS[index].label)}</h2>` +
    summary +
    `<form class="apply__form" novalidate>` +
    groups +
    `<div class="apply__nav">` +
    `<button type="button" name="back">Back</button>` +
    `<button type="submit" name="next">Next</button>` +
    `</div>` +
    `</form>` +
    `</section>`
  );
}
