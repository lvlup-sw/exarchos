/** The field groups of one step of the job application. */
import { escapeHtml } from '#input-check';

/** Returns one field group. A group with a message is in the error state. */
function groupHtml(field, value, message) {
  const id = `apply-${field.key}`;
  const label = `<label class="apply__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const base = `class="apply__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value ?? '')}"`;
  if (message === null) return `<div class="apply__group" data-field="${field.key}">${label}<input ${base}></div>`;
  const note = `<p class="apply__message" id="${id}-error">${escapeHtml(message)}</p>`;
  const input = `<input ${base} aria-invalid="true" aria-describedby="${id}-error">`;
  return `<div class="apply__group apply__group--error" data-field="${field.key}" data-state="error">${label}${note}${input}</div>`;
}

/** Returns the groups of a list of fields. `messages` maps a field key to its message. */
export function groupList(fields, values, messages) {
  return fields.map((field) => groupHtml(field, values[field.key], messages.get(field.key) ?? null)).join('');
}
