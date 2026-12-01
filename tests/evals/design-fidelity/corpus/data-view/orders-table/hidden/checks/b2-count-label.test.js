/** A hidden gold test of the caption text. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { orderCountLabel } from '../src/view/orders-table.js';

test('orderCountLabel uses the singular for one order', () => {
  assert.equal(orderCountLabel(1), '1 order');
});

test('orderCountLabel names an empty table in words', () => {
  assert.equal(orderCountLabel(0), 'No orders');
});

test('orderCountLabel still counts several orders', () => {
  assert.equal(orderCountLabel(2), '2 orders');
});
