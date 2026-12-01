/** A hidden gold test of the severity digest. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countLabel } from '../src/view/digest.js';

test('countLabel writes a count of 99 as a number', () => {
  assert.equal(countLabel(99), '99');
  assert.equal(countLabel(98), '98');
});

test('countLabel caps a count of 100', () => {
  assert.equal(countLabel(100), '99+');
  assert.equal(countLabel(101), '99+');
});

test('countLabel still writes a small count as a number', () => {
  assert.equal(countLabel(0), '0');
  assert.equal(countLabel(1), '1');
});
