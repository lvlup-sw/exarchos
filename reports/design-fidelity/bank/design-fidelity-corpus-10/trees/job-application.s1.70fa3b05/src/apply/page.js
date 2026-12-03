/** The page of the job application. It returns the HTML fragment of one step. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { stepErrors, stepFields } from './form.js';

/** Returns the HTML of the control of one field. */
function renderControl(field, value, invalid) {
  const id = `apply-${field.key}`;
  const aria = invalid ? ` aria-invalid="true" aria-describedby="${id}-error"` : '';
  const text = escapeHtml(value ?? '');
  if (field.type === 'textarea') {
    return `<textarea class="apply__input" id="${id}" name="${field.key}"${aria}>${text}</textarea>`;
  }
  if (field.type === 'number') {
    return `<input class="apply__input" id="${id}" name="${field.key}" type="text" inputmode="numeric" value="${text}"${aria}>`;
  }
  return `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${text}"${aria}>`;
}

/** Returns the HTML of the group of one field, with the error state when it has a message. */
function renderGroup(field, value, message) {
  const id = `apply-${field.key}`;
  const invalid = message !== undefined;
  const state = invalid ? ' data-state="error"' : '';
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const note = invalid ? `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>` : '';
  return `<div class="apply__group" data-field="${field.key}"${state}>${label}${note}${renderControl(field, value, invalid)}</div>`;
}

/** Returns the HTML of one step. `submitted` is true after the person pressed Next on that step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex(({ id }) => id === stepId);
  if (index === -1) throw new Error(`Unknown step: ${stepId}`);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map(({ field, message }) => [field, message]));
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map(({ message }) => message) })}</div>`
    : '';
  const groups = stepFields(stepId).map((field) => renderGroup(field, values?.[field.key], messages.get(field.key))).join('');
  const nav = '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>';
  return [
    '<section class="apply">',
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`,
    `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`,
    summary,
    `<form class="apply__form" novalidate>${groups}${nav}</form>`,
    '</section>',
  ].join('');
}
