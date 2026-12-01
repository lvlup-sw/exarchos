/** A hidden gold test of the share of a total of zero. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatShare, plainShare, salesCsv } from '../src/report/sales-report.js';

test('formatShare gives 0.0% for a total of zero', () => {
  assert.equal(formatShare(0, 0), '0.0%');
});

test('plainShare gives 0.0 for a total of zero', () => {
  assert.equal(plainShare(0, 0), '0.0');
});

test('the file of a month with no revenue holds a share of zero', () => {
  const text = salesCsv([{ region: 'Alpha', orders: 0, revenueCents: 0 }]);
  assert.ok(!text.includes('NaN'));
  assert.ok(text.includes('0.0'));
});
