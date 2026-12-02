/** A hidden gold test of the label of the tax row. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInvoiceDrawer, taxLabel } from '../src/billing/invoice-drawer.js';

test('the tax label has no zero at the end of the rate', () => {
  assert.equal(taxLabel(850), 'Tax (8.5%)');
  assert.equal(taxLabel(1900), 'Tax (19%)');
  assert.equal(taxLabel(1000), 'Tax (10%)');
});

test('the tax label keeps each digit of the rate that is not zero', () => {
  assert.equal(taxLabel(825), 'Tax (8.25%)');
  assert.equal(taxLabel(705), 'Tax (7.05%)');
});

test('the tax row of the drawer shows the tax label of the rate of the invoice', () => {
  assert.ok(renderInvoiceDrawer('inv_1038', { today: '2026-03-10' }).includes('Tax (8.25%)'));
  assert.ok(renderInvoiceDrawer('inv_1041', { today: '2026-03-10' }).includes('Tax (19%)'));
});
