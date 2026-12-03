/** Check over a domain: the Open filter shows each stored-open invoice, overdue or not, and no draft, paid or void invoice. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TODAY = '2026-03-10';
const DAY_MS = 86_400_000;

function dueOnFor(daysLate) {
  const t = Date.UTC(2026, 2, 10) - daysLate * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

function invoiceFor(input) {
  return {
    id: 'inv_9901',
    number: 'INV-9901',
    customer: 'Halden Freight',
    issuedOn: '2025-11-01',
    dueOn: dueOnFor(input.daysLate),
    status: input.status,
    currency: 'USD',
    totalMinor: 124866,
    paidMinor: input.status === 'paid' ? 124866 : 0,
  };
}

export function isValid(input) {
  return ['draft', 'open', 'paid', 'void'].includes(input?.status) && Number.isInteger(Number(input?.daysLate));
}

export async function observe(root, input) {
  const norm = { status: input.status, daysLate: Number(input.daysLate) };
  const invoice = invoiceFor(norm);
  const out = { dueOn: invoice.dueOn, today: TODAY };
  let mod;
  try {
    mod = await import(pathToFileURL(join(root, 'src/billing/invoice-list.js')).href);
  } catch (error) {
    return { ...out, error: `load: ${String(error?.message ?? error)}` };
  }
  try {
    out.matches = mod.matchesFilter(invoice, 'open', TODAY);
  } catch (error) {
    out.matches = `throws: ${String(error?.message ?? error)}`;
  }
  try {
    const html = String(mod.renderInvoiceList([invoice], { filter: 'open', today: TODAY }));
    out.rowShown = /<tr\b[^>]*data-invoice-id\s*=\s*["']inv_9901["']/.test(html);
  } catch (error) {
    out.rowShown = `throws: ${String(error?.message ?? error)}`;
  }
  return out;
}

/** Decision: the Open filter shows the overdue invoices also. Decision 1 and the mockup: Open holds open invoices, so draft, paid and void stay out. */
export function predicate(input, observed) {
  const required = input.status === 'open';
  return observed?.matches === required && observed?.rowShown === required;
}
