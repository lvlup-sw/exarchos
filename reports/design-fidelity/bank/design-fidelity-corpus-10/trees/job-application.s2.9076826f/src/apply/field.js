/** The field group of the job application. The step pages and the single field view share it. */
import { escapeHtml } from '#input-check';

/** Returns the HTML of one field group. */
export function renderField(field, values, error) {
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
