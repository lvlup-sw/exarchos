/** The page of the job application. It puts the progress line, the title, the problem list and the form in one section. */
import { errorSummary, escapeHtml } from '#input-check';

import { STEPS } from '../config/steps.js';

import { fieldsOf, stepErrors } from './form.js';
import { groupList } from './groups.js';

/** The two buttons of each step. */
const NAV = '<div class="apply__nav"><button type="button" name="back">Back</button><button type="submit" name="next">Next</button></div>';

/** Returns the problem list of a step, or an empty text for a step with no error. */
function summaryOf(errors) {
  if (errors.length === 0) return '';
  const list = errorSummary({ title: 'There is a problem', messages: errors.map((error) => error.message) });
  return `<div class="apply__summary">${list}</div>`;
}

/** Returns the HTML of one step. Only a submitted step shows its errors. */
export function renderStep({ stepId, values = {}, submitted = false }) {
  const errors = submitted === true ? stepErrors(stepId, values) : [];
  const messages = new Map(errors.map((error) => [error.field, error.message]));
  const step = STEPS.find((candidate) => candidate.id === stepId);
  const progress = `<p class="apply__progress">Step ${STEPS.indexOf(step) + 1} of ${STEPS.length}</p>`;
  const title = `<h2 class="apply__title">${escapeHtml(step.label)}</h2>`;
  const form = `<form class="apply__form" novalidate>${groupList(fieldsOf(stepId), values, messages)}${NAV}</form>`;
  return `<section class="apply">${progress}${title}${summaryOf(errors)}${form}</section>`;
}
