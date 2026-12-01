/** A hidden gold test of the texts for the table. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatRevenue, formatShare, renderSalesReport } from '../src/report/sales-report.js';

/** Returns the text of an HTML string with each tag removed. */
function textOf(html) {
  return html.replace(/<[^>]*>/g, ' ');
}

test('formatRevenue puts a comma between each group of three digits', () => {
  assert.equal(formatRevenue(1248050), '12,480.50');
  assert.equal(formatRevenue(123456), '1,234.56');
  assert.equal(formatRevenue(100000000), '1,000,000.00');
});

test('formatRevenue puts no comma in an amount below one thousand', () => {
  assert.equal(formatRevenue(99900), '999.00');
});

test('formatShare writes one decimal place and a percent sign', () => {
  assert.equal(formatShare(1, 8), '12.5%');
  assert.equal(formatShare(1248050, 2794025), '44.7%');
});

test('the table shows the texts for the table', () => {
  const text = textOf(renderSalesReport());
  for (const cell of ['12,480.50', '9,340.00', '27,940.25', '44.7%', '100.0%']) assert.ok(text.includes(cell), cell);
});
