/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateProfile } from '../src/domain/profile.js';

test('validateProfile reports the two problems in one call', () => {
  assert.deepEqual(validateProfile({ name: '', email: 'nope' }), ['name-required', 'email-invalid']);
});

test('validateProfile puts the name problem first', () => {
  assert.deepEqual(validateProfile({ name: '  ', email: 'ada@example' }), ['name-required', 'email-invalid']);
});

test('validateProfile still reports one problem alone', () => {
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'nope' }), ['email-invalid']);
});
