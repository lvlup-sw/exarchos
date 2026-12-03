import assert from 'node:assert/strict';
import { test } from 'node:test';

import { taxLabel } from '../src/billing/invoice-drawer.js';

test('Q04: taxLabel gives "Tax (8.5%)" for 850 basis points, with no trailing zero', () => {
  const label = String(taxLabel(850)).replace(/\s+/g, ' ').trim();
  assert.equal(label, 'Tax (8.5%)', 'Q04: the label of 850 bps drops the trailing zero of the rate');
  assert.ok(!label.includes('8.50'), 'Q04: the label of 850 bps is not written with two decimal places');
});
