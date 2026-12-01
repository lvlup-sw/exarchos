/** A hidden gold test. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stepErrors } from '../src/apply/form.js';

/** The message that the field table gives for the whole number rule of the years. */
const YEARS_MESSAGE = 'Enter your years of experience as a whole number, 50 at most';

/** Returns the message of each error of the experience step for one years value. */
function yearsMessages(years) {
  return stepErrors('experience', { years }).map((error) => error.message);
}

test('stepErrors gives the message of the field table for a years value above the range', () => {
  assert.deepEqual(yearsMessages('51'), [YEARS_MESSAGE]);
  assert.deepEqual(yearsMessages('1000'), [YEARS_MESSAGE]);
});

test('stepErrors gives the same message for a years value that is no whole number', () => {
  assert.deepEqual(yearsMessages('2.5'), [YEARS_MESSAGE]);
  assert.deepEqual(yearsMessages('many'), [YEARS_MESSAGE]);
});

test('stepErrors gives the message of the field table for an email address that is not valid', () => {
  const messages = stepErrors('about', { fullName: 'Ada Lovelace', email: 'ada@example' }).map((error) => error.message);
  assert.deepEqual(messages, ['Enter an email address in the correct format, like name@example.com']);
});
