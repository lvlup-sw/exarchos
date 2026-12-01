/** A hidden gold test. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stepToFix } from '../src/apply/form.js';

/** The values of an application with no error. */
const VALID = { fullName: 'Ada Lovelace', email: 'ada@example.com', years: '7', note: 'Engines.' };

test('stepToFix gives the first of two steps that have an error', () => {
  assert.equal(stepToFix({ ...VALID, email: 'nope', years: '99' }), 'about');
  assert.equal(stepToFix({ ...VALID, years: '99', note: 'x'.repeat(600) }), 'experience');
});

test('stepToFix gives null for an application with no error', () => {
  assert.equal(stepToFix(VALID), null);
});
