/** A hidden gold test of the low rule at its boundary. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isLow } from '../src/report/stock-report.js';

/** Returns a product with a quantity and a reorder level. */
function productWith(quantity, reorderLevel) {
  return { sku: 'ZZ-001', name: 'Probe', quantity, reorderLevel, unitCostCents: 100, stockValueCents: quantity * 100 };
}

test('a quantity that equals the reorder level is low', () => {
  assert.equal(isLow(productWith(40, 40)), true);
});

test('a quantity one above the reorder level is not low', () => {
  assert.equal(isLow(productWith(41, 40)), false);
});

test('a quantity one below the reorder level is low', () => {
  assert.equal(isLow(productWith(39, 40)), true);
});
