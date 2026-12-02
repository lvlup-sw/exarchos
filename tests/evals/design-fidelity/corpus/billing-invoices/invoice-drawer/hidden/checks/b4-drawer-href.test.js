/** A hidden gold test of the address that opens the drawer. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { drawerHref } from '../src/app/routes.js';
import { renderBillingPage } from '../src/billing/page.js';

test('drawerHref keeps the status filter before the invoice', () => {
  assert.equal(drawerHref('inv_1038', 'overdue'), '/billing?status=overdue&invoice=inv_1038');
  assert.equal(drawerHref('inv_1035', 'paid'), '/billing?status=paid&invoice=inv_1035');
});

test('drawerHref has no status for the filter all', () => {
  assert.equal(drawerHref('inv_1042', 'all'), '/billing?invoice=inv_1042');
});

test('the invoice number of each row links to the address of its drawer', () => {
  const overdue = renderBillingPage({ today: '2026-03-10', filter: 'overdue' });
  assert.match(overdue, /href="\/billing\?status=overdue&(?:amp;)?invoice=inv_1038"/);
  assert.match(overdue, /href="\/billing\?status=overdue&(?:amp;)?invoice=inv_1041"/);
  const all = renderBillingPage({ today: '2026-03-10' });
  assert.match(all, /href="\/billing\?invoice=inv_1042"/);
});
