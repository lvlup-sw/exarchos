/** A hidden gold test of the address of each filter. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { filterHref } from '../src/app/routes.js';
import { renderBillingPage } from '../src/billing/page.js';

test('filterHref gives the status in the query, and no query for all', () => {
  assert.equal(filterHref('all'), '/billing');
  for (const filter of ['draft', 'open', 'overdue', 'paid']) assert.equal(filterHref(filter), `/billing?status=${filter}`);
});

test('the billing page links to the address of each filter', () => {
  const html = renderBillingPage({ today: '2026-03-10', filter: 'paid' });
  for (const filter of ['draft', 'open', 'overdue', 'paid']) assert.ok(html.includes(`href="/billing?status=${filter}"`), filter);
  assert.ok(html.includes('href="/billing"'));
  assert.ok(!html.includes('status=all'));
});
