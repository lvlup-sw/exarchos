/** The page of the job application. It renders one step from the steps and the rules of the form. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';

/** Returns the HTML of one field group. The error message sits between the label and the input. */
function fieldHtml(field, value, error) {
  const id = `apply-${field.key}`;
  const text = escapeHtml(value ?? '');
  if (!error) {
    return `<div class="apply__group" data-field="${field.key}">`
      + `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`
      + `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${text}">`
      + '</div>';
  }
  return `<div class="apply__group" data-field="${field.key}" data-state="error">`
    + `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`
    + `<p class="apply__message" id="${id}-error">${escapeHtml(error.message)}</p>`
    + `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${text}" aria-invalid="true" aria-describedby="${id}-error">`
    + '</div>';
}

/** Returns the HTML of one step. The problem list shows only after Next, and only when the step has an error. */
export function renderStep(state) {
  const { stepId, values = {}, submitted = false } = state;
  const index = STEPS.findIndex((step) => step.id === stepId);
  const step = STEPS[index];
  if (!step) throw new Error(`renderStep: unknown step "${stepId}"`);

  const errors = submitted ? stepErrors(stepId, values) : [];
  const summary = errors.length
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map((error) => error.message) })}</div>`
    : '';
  const fields = (FIELDS[stepId] ?? []).map((field) => {
    const error = errors.find((item) => item.field === field.key);
    return fieldHtml(field, values[field.key], error);
  }).join('');

  return '<section class="apply">'
    + `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`
    + `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`
    + summary
    + `<form class="apply__form" novalidate>${fields}`
    + '<div class="apply__nav">'
    + '<button type="button" name="back">Back</button>'
    + '<button type="submit" name="next">Next</button>'
    + '</div>'
    + '</form>'
    + '</section>';
}
