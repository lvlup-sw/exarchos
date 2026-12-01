/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initials } from '../src/domain/profile.js';

test('initials gives one upper-case letter for a name of one word', () => {
  assert.equal(initials('plato'), 'P');
  assert.equal(initials('Plato'), 'P');
});

test('initials gives the upper-case first letters of the first and the last word', () => {
  assert.equal(initials('ada lovelace'), 'AL');
  assert.equal(initials('grace brewster hopper'), 'GH');
  assert.equal(initials('Mary Ann Evans Cross'), 'MC');
});
