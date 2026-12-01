/** A hidden gold test of the values for the file. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fileRecord } from '../src/report/stock-report.js';

/** A product with a quantity and a stock value above one thousand. */
const KEYBOARD = { sku: 'KB-104', name: 'Keyboard, wired', quantity: 1250, reorderLevel: 400, unitCostCents: 1890, stockValueCents: 2362500 };

/** A product with each number above one million. */
const BOLT = { sku: 'BT-900', name: 'Bolt', quantity: 1000000, reorderLevel: 10, unitCostCents: 123456789, stockValueCents: 100000000 };

test('fileRecord gives each value of a product as a text', () => {
  assert.deepEqual(fileRecord(KEYBOARD), { sku: 'KB-104', name: 'Keyboard, wired', quantity: '1250', unitCost: '18.90', stockValue: '23625.00' });
});

test('fileRecord gives a number with no comma', () => {
  const record = fileRecord(BOLT);
  assert.equal(record.quantity, '1000000');
  assert.equal(record.unitCost, '1234567.89');
  assert.equal(record.stockValue, '1000000.00');
});

test('fileRecord gives an amount with no dollar sign', () => {
  const record = fileRecord(KEYBOARD);
  assert.ok(!record.unitCost.includes('$'));
  assert.ok(!record.stockValue.includes('$'));
});
