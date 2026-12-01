/** A hidden gold test of the columns of the file. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { salesCsv } from '../src/report/sales-report.js';

/** Two regions. Each amount is below one thousand, so the text of a revenue holds no comma. */
const SALES = [
  { region: 'Alpha', orders: 7, revenueCents: 50000 },
  { region: 'Beta', orders: 2, revenueCents: 12500 },
];

/** Returns the lines of a file text. */
function linesOf(text) {
  return text.split(/\r?\n/).filter((line) => line !== '');
}

test('the first line holds the headings in the order of the design', () => {
  assert.equal(linesOf(salesCsv(SALES))[0], 'Region,Orders,Revenue,Share');
});

test('a list with no region gives the heading line alone', () => {
  assert.deepEqual(linesOf(salesCsv([])), ['Region,Orders,Revenue,Share']);
});

test('the text has no line break after its last line', () => {
  assert.ok(!/[\r\n]$/.test(salesCsv(SALES)));
  assert.equal(salesCsv([]), 'Region,Orders,Revenue,Share');
});

test('each line of a region holds its values in the order of the headings', () => {
  const [, alpha, beta, ...rest] = linesOf(salesCsv(SALES));
  assert.deepEqual(rest, []);
  const [region, orders, revenue, share] = alpha.split(',');
  assert.equal(region, 'Alpha');
  assert.equal(orders, '7');
  assert.ok(revenue.startsWith('500.00'), revenue);
  assert.ok(share.startsWith('80.0'), share);
  assert.ok(beta.startsWith('Beta,2,125.00,20.0'), beta);
});
