/** The page of the job application. It renders one step as HTML. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';
import { renderGroup } from './field-group.js';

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

/** Returns the HTML of one field on its own, with the title of its step. */
export function renderField({ stepId, fieldKey, field: fieldName, values = {}, submitted = false }) {
  const key = fieldKey ?? fieldName;
  const step = STEPS.find((item) => item.id === stepId);
  const field = FIELDS.find((item) => item.key === key && item.step === stepId);
  const error = submitted ? stepErrors(stepId, values).find((e) => e.field === key) : undefined;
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
