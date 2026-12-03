/** The page of the job application. It renders one step as HTML. */
import { errorSummary, escapeHtml } from '#input-check';
import { STEPS } from '../config/steps.js';
import { FIELDS, stepErrors } from './form.js';
import { renderField } from './field.js';

/** Returns the HTML of one step. */
export function renderStep({ stepId, values, submitted }) {
  const index = STEPS.findIndex((step) => step.id === stepId);
  if (index < 0) throw new Error(`Unknown step: ${stepId}`);
  const errors = submitted ? stepErrors(stepId, values) : [];
  const summary =
    errors.length > 0
      ? `<div class="apply__summary">${errorSummary({ messages: errors.map((e) => e.message) })}</div>`
      : '';
  const fields = FIELDS[stepId].map((field) =>
    renderField(
      field,
      values,
      errors.find((e) => e.field === field.key),
    ),
  );
  const back = index === 0 ? ' disabled' : '';
  return `<section class="apply">
  <p class="apply__progress">Step ${index + 1} of ${STEPS.length}</p>
  <h2 class="apply__title">${escapeHtml(STEPS[index].label)}</h2>
  ${summary}
  <form class="apply__form" novalidate>
    ${fields.join('\n    ')}
    <div class="apply__nav">
      <button type="button" name="back"${back}>Back</button>
      <button type="submit" name="next">Next</button>
    </div>
  </form>
</section>`;
}

/** Returns the HTML of one field on its own, for the "Change one answer" view. */
export function renderFieldView({ stepId, fieldKey, values, submitted }) {
  const step = STEPS.find((item) => item.id === stepId);
  if (!step) throw new Error(`Unknown step: ${stepId}`);
  const field = (FIELDS[stepId] ?? []).find((item) => item.key === fieldKey);
  if (!field) throw new Error(`Unknown field: ${fieldKey}`);
  const error = submitted ? stepErrors(stepId, values).find((e) => e.field === fieldKey) : undefined;
  const summary = error
    ? `<div class="apply__summary">${errorSummary({ messages: [error.message] })}</div>`
    : '';
  return `<section class="apply">
  <h2 class="apply__title">${escapeHtml(step.label)}</h2>
  ${summary}
  <form class="apply__form" novalidate>
    ${renderField(field, values, error)}
    <div class="apply__nav">
      <button type="button" name="back">Back</button>
      <button type="submit" name="save">Save</button>
    </div>
  </form>
</section>`;
}
