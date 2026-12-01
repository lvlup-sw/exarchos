/** A hidden gold test. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stepErrors } from '../src/apply/form.js';

/** Returns the keys of the fields that have an error for one years value. */
function failingFields(years) {
  return stepErrors('experience', { years }).map((error) => error.field);
}

test('stepErrors takes the two ends of the years range', () => {
  assert.deepEqual(stepErrors('experience', { years: '0' }), []);
  assert.deepEqual(stepErrors('experience', { years: '50' }), []);
});

test('stepErrors refuses a years value outside the range', () => {
  assert.deepEqual(failingFields('51'), ['years']);
  assert.deepEqual(failingFields('-1'), ['years']);
});

test('stepErrors refuses a years value that is not a whole number', () => {
  assert.deepEqual(failingFields('2.5'), ['years']);
});

test('stepErrors lists the errors of a step in the order of its fields', () => {
  assert.deepEqual(stepErrors('about', { email: 'nope' }), [
    { field: 'fullName', message: 'Enter your full name' },
    { field: 'email', message: 'Enter an email address in the correct format, like name@example.com' },
  ]);
});
