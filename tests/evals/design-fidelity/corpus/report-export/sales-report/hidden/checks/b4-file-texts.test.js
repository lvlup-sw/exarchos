/** A hidden gold test of the texts for the file. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { plainRevenue, plainShare, salesCsv } from '../src/report/sales-report.js';

/** Two regions with amounts above one thousand. */
const SALES = [
  { region: 'North', orders: 128, revenueCents: 1248050 },
  { region: 'South', orders: 96, revenueCents: 934000 },
];

test('plainRevenue writes two decimal places and no comma', () => {
  assert.equal(plainRevenue(1248050), '12480.50');
  assert.equal(plainRevenue(100000000), '1000000.00');
});

test('plainShare writes one decimal place and no percent sign', () => {
  assert.equal(plainShare(1, 8), '12.5');
  assert.equal(plainShare(1248050, 2182050), '57.2');
});

test('the file holds each revenue and each share as a text for the file', () => {
  const text = salesCsv(SALES);
  const north = text.split(/\r?\n/).find((line) => line.startsWith('North'));
  assert.ok(north.includes('12480.50'), north);
  assert.ok(north.includes('57.2'), north);
  assert.ok(!text.includes('"'));
  assert.ok(!text.includes('%'));
});
