/** The visible suite of the job application form. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stepErrors, stepToFix } from '../src/apply/form.js';
import { renderStep } from '../src/apply/page.js';

/** The values of an application with no error. */
const VALID = { fullName: 'Ada Lovelace', email: 'ada@example.com', years: '7', note: 'I like engines.' };

test('stepErrors gives the message of each required field that is empty', () => {
  assert.deepEqual(stepErrors('about', {}), [
    { field: 'fullName', message: 'Enter your full name' },
    { field: 'email', message: 'Enter your email address' },
  ]);
  assert.deepEqual(stepErrors('experience', {}), [{ field: 'years', message: 'Enter your years of experience' }]);
});

test('stepErrors gives the message of a value that fails a later rule', () => {
  assert.deepEqual(stepErrors('about', { ...VALID, email: 'ada at example' }), [
    { field: 'email', message: 'Enter an email address in the correct format, like name@example.com' },
  ]);
  assert.deepEqual(stepErrors('experience', { years: 'many' }), [
    { field: 'years', message: 'Enter your years of experience as a whole number, 50 at most' },
  ]);
  assert.deepEqual(stepErrors('message', { note: 'x'.repeat(600) }), [{ field: 'note', message: 'Your answer must be 500 characters or fewer' }]);
});

test('stepErrors gives no error for a step with valid values', () => {
  for (const stepId of ['about', 'experience', 'message']) assert.deepEqual(stepErrors(stepId, VALID), []);
});

test('stepToFix gives null with no error, and the step with the error', () => {
  assert.equal(stepToFix(VALID), null);
  assert.equal(stepToFix({ ...VALID, years: 'many' }), 'experience');
});

test('renderStep returns the page of a step', () => {
  const about = renderStep({ stepId: 'about', values: VALID, submitted: false });
  for (const text of ['Step 1 of 3', 'About you', 'Full name', 'Email address', 'Back', 'Next']) assert.ok(about.includes(text), text);
  const experience = renderStep({ stepId: 'experience', values: VALID, submitted: false });
  for (const text of ['Step 2 of 3', 'Experience', 'Years of experience']) assert.ok(experience.includes(text), text);
});

test('renderStep shows the message of a field with an error after Next', () => {
  const html = renderStep({ stepId: 'about', values: { email: 'ada@example.com' }, submitted: true });
  assert.ok(html.includes('Enter your full name'));
  assert.ok(!html.includes('Enter your email address'));
});
