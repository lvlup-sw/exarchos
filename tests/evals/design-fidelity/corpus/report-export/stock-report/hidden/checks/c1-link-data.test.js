/** A hidden gold test of the file that the export link downloads. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fileColumns, fileRecord, renderStockReport } from '../src/report/stock-report.js';
import { exportLink } from '../vendor/csv-export/index.js';

/** Two products. One name holds a comma, so its field needs quotes. */
const PRODUCTS = [
  { sku: 'KB-104', name: 'Keyboard, wired', quantity: 1250, reorderLevel: 400, unitCostCents: 1890, stockValueCents: 2362500 },
  { sku: 'MS-220', name: 'Mouse', quantity: 38, reorderLevel: 150, unitCostCents: 950, stockValueCents: 36100 },
];

/** Returns the text that the download link of an HTML string holds, or null when the string has no such link. */
function downloadText(html) {
  const link = /<a\b[^>]*\bdownload\b[^>]*>/.exec(html);
  const href = link === null ? null : /\bhref="data:text\/csv[^,"]*,([^"]*)"/.exec(link[0]);
  return href === null ? null : decodeURIComponent(href[1]);
}

test('the export link downloads the columns of fileColumns and one fileRecord for each product', () => {
  const expected = exportLink({ filename: 'probe.csv', columns: fileColumns(), records: PRODUCTS.map((product) => fileRecord(product)) });
  assert.equal(downloadText(renderStockReport(PRODUCTS)), downloadText(expected));
});
