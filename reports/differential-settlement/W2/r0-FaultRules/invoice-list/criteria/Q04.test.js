/** Q04: the list writes dates with formatDay and counts late days with daysBetween of the dates package. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.TZ = 'America/New_York';

const { daysBetween, formatDay } = await import('../packages/dates/index.js');
const { invoiceStatus, lateNote, renderInvoiceList } = await import('../src/billing/invoice-list.js');

/** The day that the test reads as today. */
const TODAY = '2026-03-10';

/** Returns an open invoice summary with the given fields. */
function invoice(fields) {
  return {
    id: 'inv_2001',
    number: 'INV-2001',
    customer: 'Tern Outfitters',
    issuedOn: '2026-01-05',
    dueOn: '2026-03-07',
    status: 'open',
    currency: 'USD',
    totalMinor: 7300,
    paidMinor: 0,
    ...fields,
  };
}

/** Returns the collapsed text of the due cell of the row of an invoice. */
function dueCellText(html, id) {
  const row = new RegExp(`<tr[^>]*data-invoice-id="${id}"[^>]*>([\\s\\S]*?)</tr>`).exec(html);
  assert.ok(row, `row of ${id} exists`);
  const cell = /<td[^>]*data-col="due"[^>]*>([\s\S]*?)<\/td>/.exec(row[1]);
  assert.ok(cell, 'the row has a due cell');
  return cell[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('the late note counts whole UTC days with daysBetween, in a host zone with a clock change', () => {
  const late = invoice({ dueOn: '2026-03-07' });
  assert.equal(invoiceStatus(late, TODAY), 'overdue', 'the condition holds: the invoice is overdue');
  const days = daysBetween(late.dueOn, TODAY);
  assert.equal(days, 3, 'daysBetween gives 3 UTC days across the New York clock change');
  assert.equal(lateNote(late, TODAY), `${days}d overdue`, 'the late note counts the days with daysBetween');
});

test('the due cell writes the date with formatDay and the late count of daysBetween', () => {
  const late = invoice({ dueOn: '2026-03-07' });
  const html = renderInvoiceList([late], { filter: 'all', today: TODAY });
  const text = dueCellText(html, late.id);
  assert.ok(text.includes(formatDay(late.dueOn)), 'the due date is in the style of formatDay');
  assert.ok(text.includes('7 Mar 2026'), 'the due date reads 7 Mar 2026');
  assert.ok(!text.includes('Mar 7, 2026'), 'the due date is not in the style of the legacy shortDate');
  assert.ok(text.includes(`${daysBetween(late.dueOn, TODAY)}d overdue`), 'the due cell holds the late count of daysBetween');
});

test('the due cell of an open invoice that is not late writes the date with formatDay', () => {
  const open = invoice({ id: 'inv_2002', number: 'INV-2002', dueOn: '2026-06-30' });
  const html = renderInvoiceList([open], { filter: 'all', today: TODAY });
  assert.equal(dueCellText(html, open.id), formatDay(open.dueOn), 'the due cell is exactly the formatDay text');
});
