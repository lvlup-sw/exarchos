import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderInvoiceList } from '../src/billing/invoice-list.js';
import { filterHref } from '../src/app/routes.js';

const TODAY = '2026-03-10';

test('a filter with no invoices shows a link back to All below the empty state', () => {
  const html = renderInvoiceList([], { filter: 'paid', today: TODAY });
  assert.ok(html.includes('No invoices') && html.includes('No invoice has this status.'));
  assert.ok(html.includes(`href="${filterHref('all')}"`));
  assert.ok(html.lastIndexOf('href="/billing"') > html.indexOf('No invoice has this status.'));
});

test('the All filter with no invoices shows no link back', () => {
  const html = renderInvoiceList([], { filter: 'all', today: TODAY });
  assert.ok(html.includes('data-state="empty"'));
  const empty = html.slice(html.indexOf('data-state="empty"'));
  assert.ok(!empty.includes('<a '));
});
