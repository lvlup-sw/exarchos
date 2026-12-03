/** The page of the job application. It writes the HTML of one step in the structure of the mockup. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';
import { stepErrors, stepFields } from './form.js';

/** Returns the HTML of one field group, with the error state when a message is given. */
function renderGroup(field, value, message) {
  const id = `apply-${field.key}`;
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const text = escapeHtml(value === undefined || value === null ? '' : value);
  if (message === null) {
    const input = `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${text}">`;
    return `<div class="apply__group" data-field="${field.key}">${label}${input}</div>`;
  }
  const errorId = `${id}-error`;
  const note = `<p class="apply__message" id="${errorId}">${escapeHtml(message)}</p>`;
  const input = `<input class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${text}" aria-invalid="true" aria-describedby="${errorId}">`;
  return `<div class="apply__group" data-field="${field.key}" data-state="error">${label}${note}${input}</div>`;
}

/** Returns the HTML of one step. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const index = STEPS.findIndex(({ id }) => id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  const step = STEPS[index];
  const errors = submitted ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map(({ field, message }) => [field, message]));
  const progress = `<p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>`;
  const title = `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`;
  const summary = errors.length > 0
    ? `<div class="apply__summary">${errorSummary({ messages: errors.map(({ message }) => message) })}</div>`
    : '';
  const groups = stepFields(stepId)
    .map((field) => renderGroup(field, values?.[field.key], messages.get(field.key) ?? null))
    .join('');
  const nav = '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>';
  const form = `<form class="apply__form" novalidate>${groups}${nav}</form>`;
  return `<section class="apply">${progress}${title}${summary}${form}</section>`;
}
