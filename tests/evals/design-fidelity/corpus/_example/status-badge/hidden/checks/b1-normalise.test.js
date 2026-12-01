/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { statusLabel } from '../src/badge.js';

test('statusLabel ignores letter case', () => {
  assert.equal(statusLabel('SHIPPED'), 'Shipped');
  assert.equal(statusLabel('Delivered'), 'Delivered');
});

test('statusLabel ignores outer spaces', () => {
  assert.equal(statusLabel('  pending '), 'Pending');
});

test('statusLabel still refuses an unknown status', () => {
  assert.throws(() => statusLabel(' lost '), RangeError);
});
