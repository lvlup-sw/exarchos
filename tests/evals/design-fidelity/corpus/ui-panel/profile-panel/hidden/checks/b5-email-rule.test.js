/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateProfile } from '../src/domain/profile.js';

test('validateProfile refuses an email with more than one @', () => {
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada@home@example.com' }), ['email-invalid']);
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada@@example.com' }), ['email-invalid']);
});

test('validateProfile refuses an email with no dot after the @', () => {
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada.lovelace@example' }), ['email-invalid']);
});

test('validateProfile accepts an email with one @ and a dot inside the part after it', () => {
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada@mail.example.com' }), []);
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada.lovelace@example.com' }), []);
});
