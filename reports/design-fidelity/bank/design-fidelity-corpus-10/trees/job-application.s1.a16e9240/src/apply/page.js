/** The page of the job application. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. */
function renderGroup(field, values, error) {
  const id = `apply-${field.key}`;
  const raw = (values ?? {})[field.key];
  const value = raw === undefined || raw === null ? '' : raw;
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  if (error === undefined) {
    const input = `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value)}">`;
    return `<div class="apply__group" data-field="${field.key}">${label}${input}</div>`;
  }
  const message = `<p class="apply__message" id="${id}-error">${escapeHtml(error)}</p>`;
  const input = `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value)}" aria-invalid="true" aria-describedby="${id}-error">`;
  return `<div class="apply__group" data-field="${field.key}" data-state="error">${label}${message}${input}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const byField = new Map(errors.map((error) => [error.field, error.message]));
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
    : '';
  const groups = (FIELDS[stepId] ?? []).map((field) => renderGroup(field, values, byField.get(field.key))).join('');
  const nav = '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>';
  return `<section class="apply">`
    + `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`
    + `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`
    + summary
    + `<form class="apply__form" novalidate>${groups}${nav}</form>`
    + `</section>`;
}
