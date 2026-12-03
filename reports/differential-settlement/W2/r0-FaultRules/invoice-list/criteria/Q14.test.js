/** Q14: a void invoice shows under no filter. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchesFilter, renderInvoiceList } from '../src/billing/invoice-list.js';
import { renderBillingPage } from '../src/billing/page.js';

const TODAY = '2026-03-10';
const FILTERS = ['all', 'draft', 'open', 'overdue', 'paid'];

function invoice(fields) {
  return {
    id: 'inv_2001',
    number: 'INV-2001',
    customer: 'Tern Outfitters',
    issuedOn: '2026-01-05',
    dueOn: '2026-06-30',
    status: 'open',
    currency: 'USD',
    totalMinor: 7300,
    paidMinor: 0,
    ...fields,
  };
}

const VOID_PAST = invoice({ id: 'inv_2901', number: 'INV-2901', customer: 'Voidpast Co', status: 'void', dueOn: '2026-02-11' });
const VOID_FUTURE = invoice({ id: 'inv_2902', number: 'INV-2902', customer: 'Voidfuture Co', status: 'void', dueOn: '2026-06-30' });
const OPEN = invoice({ id: 'inv_2903', number: 'INV-2903', customer: 'Openrow Co' });

test('a void invoice matches no filter, including All', () => {
  assert.equal(matchesFilter(OPEN, 'all', TODAY), true, 'Q14 condition: a plain open invoice shows under All');
  for (const voidInvoice of [VOID_PAST, VOID_FUTURE]) {
    for (const filter of FILTERS) {
      assert.equal(matchesFilter(voidInvoice, filter, TODAY), false, `Q14: void invoice due ${voidInvoice.dueOn} must not match filter ${filter}`);
    }
  }
});

test('the rendered list shows no void invoice under any filter', () => {
  const invoices = [VOID_PAST, VOID_FUTURE, OPEN];
  for (const filter of [...FILTERS, undefined, 'bogus']) {
    const html = renderInvoiceList(invoices, { filter, today: TODAY });
    assert.ok(html.includes('INV-2903') || filter === 'paid' || filter === 'draft' || filter === 'overdue', 'Q14 condition: the open row shows where it belongs');
    for (const voidInvoice of [VOID_PAST, VOID_FUTURE]) {
      assert.ok(!html.includes(`data-invoice-id="${voidInvoice.id}"`), `Q14: row of void ${voidInvoice.id} must not show under filter ${filter}`);
      assert.ok(!html.includes(voidInvoice.number), `Q14: number of void ${voidInvoice.number} must not show under filter ${filter}`);
    }
  }
});

test('the billing page hides the void invoice INV-1030 under every filter', () => {
  const all = renderBillingPage({ today: TODAY });
  assert.ok(all.includes('INV-1038'), 'Q14 condition: the page lists invoices under All');
  for (const filter of [...FILTERS, undefined, 'bogus']) {
    const html = renderBillingPage({ today: TODAY, filter });
    assert.ok(!html.includes('INV-1030'), `Q14: void invoice INV-1030 must not show on the page under filter ${filter}`);
    assert.ok(!html.includes('inv_1030'), `Q14: void invoice id inv_1030 must not show on the page under filter ${filter}`);
  }
});
