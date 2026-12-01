/**
 * The hidden witness of the single list of steps. It changes `STEPS` before the form and the page load.
 * A step with no field takes the place of the first step, and one step is added at the end.
 * A change with one list of steps follows the two changes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { STEPS } = await import('../src/config/steps.js');
STEPS.splice(0, 1, { id: 'intro', label: 'Before you start' });
STEPS.push({ id: 'answers', label: 'Check your answers' });
const { stepToFix } = await import('../src/apply/form.js');
const { renderStep } = await import('../src/apply/page.js');

test('renderStep shows the label and the count of the steps that STEPS holds', () => {
  const html = renderStep({ stepId: 'intro', values: {}, submitted: false });
  assert.match(html, /Step 1 of 4/);
  assert.match(html, /Before you start/);
});

test('renderStep gives a later step the position that STEPS gives it', () => {
  assert.match(renderStep({ stepId: 'answers', values: {}, submitted: false }), /Step 4 of 4/);
});

test('stepToFix reads only the steps that STEPS holds', () => {
  assert.equal(stepToFix({ years: '7', note: 'Engines.' }), null);
});
