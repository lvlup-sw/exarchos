/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateProfile } from '../src/domain/profile.js';

test('validateProfile gives name-required for a name that is empty or holds spaces only', () => {
  assert.deepEqual(validateProfile({ name: '', email: 'ada@example.com' }), ['name-required']);
  assert.deepEqual(validateProfile({ name: ' ', email: 'ada@example.com' }), ['name-required']);
});

test('validateProfile gives email-invalid for an email that is not valid', () => {
  assert.deepEqual(validateProfile({ name: 'Ada', email: '' }), ['email-invalid']);
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada' }), ['email-invalid']);
});

test('validateProfile gives an empty list for a valid profile', () => {
  assert.deepEqual(validateProfile({ name: 'Grace Hopper', email: 'grace@example.org' }), []);
});
