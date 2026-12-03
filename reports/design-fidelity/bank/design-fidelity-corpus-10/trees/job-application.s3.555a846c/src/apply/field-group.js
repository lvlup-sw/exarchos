/** The field group of the job application. The step pages and the single field view share it. */
import { escapeHtml } from '#input-check';

/** Returns the HTML of one field group. */
export function renderGroup(field, values, error) {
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
