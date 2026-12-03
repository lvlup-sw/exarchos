/** The page of the job application: the HTML of one step with its fields and, after Next, its errors. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { fieldsOf, stepErrors } from './form.js';

/** Returns the HTML of one field: its group, its label, its message when it has an error, and its input. */
function renderField({ field, label, type }, value, message) {
  const id = `apply-${field}`;
  const messageId = `${id}-error`;
  const hasError = message !== undefined;
  const lines = [
    `<div class="apply__group" data-field="${field}"${hasError ? ' data-state="error"' : ''}>`,
    `<label class="apply__label" for="${id}">${escapeHtml(label)}</label>`,
  ];
  if (hasError) lines.push(`<p class="apply__message" id="${messageId}">${escapeHtml(message)}</p>`);
  const invalid = hasError ? ` aria-invalid="true" aria-describedby="${messageId}"` : '';
  lines.push(`<input class="apply__input" id="${id}" name="${field}" type="${type}" value="${escapeHtml(value ?? '')}"${invalid}>`);
  lines.push('</div>');
  return lines.join('\n');
}

/** Returns the HTML of one step. The errors show only when `submitted` is true, after Next on that step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index === -1) throw new Error(`renderStep: no step has the id ${stepId}`);
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map(({ field, message }) => [field, message]));
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map(({ message }) => message) })}</div>`
    : '';
  const groups = fieldsOf(stepId).map((spec) => renderField(spec, values[spec.field], messages.get(spec.field)));
  return [
    '<section class="apply">',
    `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`,
    `<h2 class="apply__title">${escapeHtml(STEPS[index].label)}</h2>`,
    summary,
    '<form class="apply__form" novalidate>',
    ...groups,
    '<div class="apply__nav">',
    '<button type="button" name="back">Back</button>',
    '<button type="submit" name="next">Next</button>',
    '</div>',
    '</form>',
    '</section>',
  ].filter((line) => line !== '').join('\n');
}
