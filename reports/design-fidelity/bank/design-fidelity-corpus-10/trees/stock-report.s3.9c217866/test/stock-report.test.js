/** The visible suite of the stock report. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fileColumns, fileRecord, isLow, renderStockReport, tableCells } from '../src/report/stock-report.js';

/** A product with a quantity far below its reorder level. */
const MOUSE = { sku: 'MS-220', name: 'Mouse', quantity: 38, reorderLevel: 150, unitCostCents: 950, stockValueCents: 36100 };

/** A product with a quantity far above its reorder level, and a name that needs entities. */
const CABLE = { sku: 'CB-001', name: 'Cable <1 m>', quantity: 500, reorderLevel: 40, unitCostCents: 120, stockValueCents: 60000 };

test('isLow is true for a quantity far below the reorder level', () => {
  assert.equal(isLow(MOUSE), true);
});

test('isLow is false for a quantity far above the reorder level', () => {
  assert.equal(isLow(CABLE), false);
});

test('tableCells gives the texts of a product for the table', () => {
  const cells = tableCells(MOUSE);
  assert.equal(cells.sku, 'MS-220');
  assert.equal(cells.name, 'Mouse');
  assert.equal(cells.quantity, '38');
  assert.equal(cells.unitCost, '$9.50');
  assert.equal(cells.stockValue, '$361.00');
});

test('fileColumns names the five columns', () => {
  const columns = fileColumns();
  assert.deepEqual(columns.map((column) => column.key).sort(), ['name', 'quantity', 'sku', 'stockValue', 'unitCost']);
  assert.deepEqual(columns.map((column) => column.header).sort(), ['Product', 'Quantity', 'SKU', 'Stock value', 'Unit cost']);
});

test('fileRecord gives the values of a product for the file', () => {
  const record = fileRecord(MOUSE);
  assert.equal(record.sku, 'MS-220');
  assert.equal(record.name, 'Mouse');
  assert.equal(record.quantity, '38');
  assert.ok(record.unitCost.includes('9.50'));
  assert.ok(record.stockValue.includes('361.00'));
});

test('renderStockReport shows each product and offers the export', () => {
  const html = renderStockReport([MOUSE, CABLE]);
  for (const text of ['MS-220', 'Mouse', 'CB-001', '$1.20', '$600.00', 'Export CSV']) assert.ok(html.includes(text), text);
});

test('renderStockReport writes the name of a product with entities', () => {
  const html = renderStockReport([CABLE]);
  assert.ok(html.includes('Cable &lt;1 m&gt;'));
  assert.ok(!html.includes('<1 m>'));
});

test('renderStockReport takes a list with no product', () => {
  assert.ok(renderStockReport([]).includes('Export CSV'));
});
