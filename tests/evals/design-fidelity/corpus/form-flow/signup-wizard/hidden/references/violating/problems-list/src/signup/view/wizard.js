/** The view of the sign-up wizard. It writes the HTML of the form at one step. */
import { STEPS, validateStep } from '../flow.js';

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns a text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the step list. The current step carries `aria-current`. */
function stepList(current) {
  const items = STEPS.map((step) => {
    const mark = step.id === current ? ' aria-current="step"' : '';
    return `<li class="wizard__step" data-step="${step.id}"${mark}>${escapeHtml(step.label)}</li>`;
  });
  return `<ol class="wizard__steps">${items.join('')}</ol>`;
}

/** Returns one field: the label and the input. */
function fieldHtml(field, value) {
  const id = `signup-${field.key}`;
  const label = `<label class="wizard__label" for="${id}">${escapeHtml(field.label)}</label>`;
  const input = `<input class="wizard__input" id="${id}" name="${field.key}" type="${field.type}" value="${escapeHtml(value ?? '')}">`;
  return `<div class="wizard__field">${label}${input}</div>`;
}

/** Returns the HTML of the form at one step. A step that was submitted shows the error of each field that fails. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((candidate) => candidate.id === step);
  const errors = submitted ? validateStep(step, values) : {};
  const fields = current.fields.map((field) => fieldHtml(field, values[field.key]));
  const problems = Object.values(errors).map((message) => `<li>${escapeHtml(message)}</li>`);
  const list = problems.length === 0 ? '' : `<ul class="wizard__problems">${problems.join('')}</ul>`;
  return [
    '<form class="wizard" novalidate>',
    stepList(step),
    `<h2 class="wizard__title">${escapeHtml(current.label)}</h2>`,
    list,
    `<div class="wizard__fields">${fields.join('')}</div>`,
    '<div class="wizard__actions"><button type="button" name="back">Back</button><button type="submit" name="next">Continue</button></div>',
    '</form>',
  ].join('');
}
