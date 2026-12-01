/** The view of the sign-up wizard. It puts the step list, the title, the fields and the buttons in one form. */
import { validateStep } from '../flow.js';
import { escapeHtml } from '../html.js';
import { STEPS } from '../steps.js';

import { fieldList } from './fields.js';
import { stepList } from './step-list.js';

/** The two buttons of each step. */
const ACTIONS = '<div class="wizard__actions"><button type="button" name="back">Back</button><button type="submit" name="next">Continue</button></div>';

/** Returns the HTML of the form at one step. Only a submitted step shows its errors. */
export function renderWizard({ step, values = {}, submitted = false }) {
  const current = STEPS.find((candidate) => candidate.id === step);
  const errors = submitted === true ? validateStep(step, values) : {};
  const title = `<h2 class="wizard__title">${escapeHtml(current.label)}</h2>`;
  return `<form class="wizard" novalidate>${stepList(step)}${title}${fieldList(current.fields, values, errors)}${ACTIONS}</form>`;
}
