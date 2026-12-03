/** The page of the job application. It renders one step as HTML. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. */
function renderGroup(field, values, error) {
  const id = `apply-${field.key}`;
  const raw = values?.[field.key];
  const value = escapeHtml(raw === undefined || raw === null ? '' : raw);
  const message = error ? `<p class="apply__message" id="${id}-error">${escapeHtml(error.message)}</p>` : '';
  const state = error ? ' aria-invalid="true" aria-describedby="' + id + '-error"' : '';
  const inputmode = field.inputmode ? ` inputmode="${field.inputmode}"` : '';
  const control = field.type === 'textarea'
    ? `<textarea class="apply__input" id="${id}" name="${field.key}" rows="5"${state}>${value}</textarea>`
    : `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}"${inputmode} value="${value}"${state}>`;
  const groupState = error ? ' data-state="error"' : '';
  return `<div class="apply__group" data-field="${field.key}"${groupState}>`
    + `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>${message}${control}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map((e) => e.message) })}</div>`
    : '';
  const groups = FIELDS.filter((field) => field.step === stepId)
    .map((field) => renderGroup(field, values, errors.find((e) => e.field === field.key)))
    .join('');
  const back = index === 0 ? ' disabled' : '';
  return `<section class="apply">`
    + `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`
    + `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`
    + summary
    + `<form class="apply__form" novalidate>${groups}`
    + `<div class="apply__nav"><button type="button" name="back"${back}>Back</button>`
    + `<button type="submit" name="next">Next</button></div></form></section>`;
}

/** Returns the HTML of the view that changes one field of a step on its own. */
export function renderField({ stepId, fieldKey, values = {}, submitted = false }) {
  const step = STEPS.find((candidate) => candidate.id === stepId);
  const field = FIELDS.find((candidate) => candidate.step === stepId && candidate.key === fieldKey);
  if (!step || !field) throw new Error(`Unknown field ${fieldKey} of step ${stepId}`);
  const error = submitted ? stepErrors(stepId, values).find((e) => e.field === fieldKey) : undefined;
  const summary = error
    ? `<div class="apply__summary">${errorSummary({ messages: [error.message] })}</div>`
    : '';
  return `<section class="apply">`
    + `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`
    + summary
    + `<form class="apply__form" novalidate>${renderGroup(field, values, error)}`
    + `<div class="apply__nav"><button type="button" name="back">Back</button>`
    + `<button type="submit" name="save">Save</button></div></form></section>`;
}
