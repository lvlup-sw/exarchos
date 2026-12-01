/** A hidden gold test of the columns of the file. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fileColumns } from '../src/report/stock-report.js';

test('fileColumns gives the headings in the order of the table', () => {
  const headings = fileColumns().map((column) => column.header);
  assert.deepEqual(headings, ['SKU', 'Product', 'Quantity', 'Unit cost', 'Stock value']);
});

test('fileColumns gives the keys in the order of the table', () => {
  const keys = fileColumns().map((column) => column.key);
  assert.deepEqual(keys, ['sku', 'name', 'quantity', 'unitCost', 'stockValue']);
});
