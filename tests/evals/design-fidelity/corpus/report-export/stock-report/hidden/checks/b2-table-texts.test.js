/** A hidden gold test of the texts for the table. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderStockReport, tableCells } from '../src/report/stock-report.js';

/** A product with a quantity and a stock value above one thousand. */
const KEYBOARD = { sku: 'KB-104', name: 'Keyboard, wired', quantity: 1250, reorderLevel: 400, unitCostCents: 1890, stockValueCents: 2362500 };

/** A product with each number above one million. */
const BOLT = { sku: 'BT-900', name: 'Bolt', quantity: 1000000, reorderLevel: 10, unitCostCents: 123456789, stockValueCents: 100000000 };

/** Returns the text of an HTML string with each tag removed. */
function textOf(html) {
  return html.replace(/<[^>]*>/g, ' ');
}

test('tableCells gives a quantity with a comma between each group of three digits', () => {
  assert.equal(tableCells(KEYBOARD).quantity, '1,250');
  assert.equal(tableCells(BOLT).quantity, '1,000,000');
});

test('tableCells gives an amount with a dollar sign, the commas and two decimal places', () => {
  assert.equal(tableCells(KEYBOARD).unitCost, '$18.90');
  assert.equal(tableCells(KEYBOARD).stockValue, '$23,625.00');
  assert.equal(tableCells(BOLT).unitCost, '$1,234,567.89');
});

test('the table shows the texts for the table', () => {
  const text = textOf(renderStockReport([KEYBOARD]));
  for (const cell of ['1,250', '$18.90', '$23,625.00']) assert.ok(text.includes(cell), cell);
});
