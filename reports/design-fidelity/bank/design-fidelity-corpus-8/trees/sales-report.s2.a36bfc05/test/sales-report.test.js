/** The visible suite of the sales report. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatRevenue, formatShare, plainRevenue, plainShare, renderSalesReport, salesCsv } from '../src/report/sales-report.js';

/** Two regions with small numbers. */
const SALES = [
  { region: 'Alpha', orders: 3, revenueCents: 75000 },
  { region: 'Beta', orders: 1, revenueCents: 25000 },
];

/** Returns the lines of a file text. */
function linesOf(text) {
  return text.trim().split(/\r?\n/);
}

test('formatRevenue writes two decimal places', () => {
  assert.equal(formatRevenue(99900), '999.00');
  assert.equal(formatRevenue(120), '1.20');
  assert.equal(formatRevenue(5), '0.05');
});

test('plainRevenue writes two decimal places', () => {
  assert.equal(plainRevenue(99900), '999.00');
  assert.equal(plainRevenue(5), '0.05');
});

test('formatShare writes one decimal place and a percent sign', () => {
  assert.equal(formatShare(1, 8), '12.5%');
  assert.equal(formatShare(1, 3), '33.3%');
});

test('plainShare writes one decimal place', () => {
  assert.equal(plainShare(1, 8), '12.5');
  assert.equal(plainShare(2, 3), '66.7');
});

test('salesCsv gives a heading line and one line for each region', () => {
  const lines = linesOf(salesCsv(SALES));
  assert.equal(lines.length, 3);
  for (const heading of ['Region', 'Orders', 'Revenue', 'Share']) assert.ok(lines[0].includes(heading), heading);
  assert.ok(lines[1].includes('Alpha'));
  assert.ok(lines[2].includes('Beta'));
});

test('salesCsv holds the revenue and the share of a region', () => {
  const lines = linesOf(salesCsv(SALES));
  assert.ok(lines[1].includes('750.00'));
  assert.ok(lines[1].includes('75.0'));
  assert.ok(lines[2].includes('250.00'));
  assert.ok(lines[2].includes('25.0'));
});

test('renderSalesReport shows each region and the total of the orders', () => {
  const html = renderSalesReport();
  for (const text of ['North', 'South', 'East', 'West', 'Total', '128', '319', '999.00']) assert.ok(html.includes(text), text);
});

test('renderSalesReport offers the export', () => {
  assert.ok(renderSalesReport().includes('Export CSV'));
});
