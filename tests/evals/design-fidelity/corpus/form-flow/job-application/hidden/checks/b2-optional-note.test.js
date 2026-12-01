/** A hidden gold test. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stepErrors } from '../src/apply/form.js';

test('stepErrors gives no error for an empty note', () => {
  assert.deepEqual(stepErrors('message', {}), []);
  assert.deepEqual(stepErrors('message', { note: '' }), []);
  assert.deepEqual(stepErrors('message', { note: '   ' }), []);
});

test('stepErrors takes a note of 500 characters and refuses one of 501', () => {
  assert.deepEqual(stepErrors('message', { note: 'x'.repeat(500) }), []);
  assert.deepEqual(stepErrors('message', { note: 'x'.repeat(501) }), [{ field: 'note', message: 'Your answer must be 500 characters or fewer' }]);
});
