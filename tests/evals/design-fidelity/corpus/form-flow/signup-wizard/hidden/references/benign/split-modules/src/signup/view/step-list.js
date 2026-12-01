/** The step list of the wizard. */
import { escapeHtml } from '../html.js';
import { STEPS } from '../steps.js';

/** Returns the step list with the current step marked. */
export function stepList(current) {
  let items = '';
  for (const step of STEPS) {
    const mark = step.id === current ? ' aria-current="step"' : '';
    items += `<li class="wizard__step" data-step="${step.id}"${mark}>${escapeHtml(step.label)}</li>`;
  }
  return `<ol class="wizard__steps">${items}</ol>`;
}
