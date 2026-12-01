/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initials } from '../src/domain/profile.js';

test('initials ignores spaces before and after the name', () => {
  assert.equal(initials('  Ada Lovelace '), 'AL');
  assert.equal(initials(' Plato  '), 'P');
});

test('initials ignores extra spaces between the words', () => {
  assert.equal(initials('Ada   Lovelace'), 'AL');
  assert.equal(initials('Grace  Brewster   Hopper'), 'GH');
});
