/** Acceptance check over the Overdue boundary: an open invoice is Open up to and on its due day, and Overdue from the day after. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The fixed day of the check. */
const TODAY = '2026-03-10';

/** Returns the ISO day that lies a count of days before the fixed day. */
function dayBefore(days) {
  const [y, m, d] = TODAY.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - days * 86_400_000).toISOString().slice(0, 10);
}

/** Returns the status that invoiceStatus gives for an unpaid open invoice that is `offset` days past its due day. */
export async function observe(root, input) {
  const offset = Number(input.offset);
  const mod = await import(pathToFileURL(join(root, 'src/billing/invoice-list.js')).href);
  const invoice = {
    id: 'inv_9001',
    number: 'INV-9001',
    customer: 'Halden Logistics',
    issuedOn: dayBefore(offset + 30),
    dueOn: dayBefore(offset),
    status: 'open',
    currency: 'USD',
    totalMinor: 50000,
    paidMinor: 0,
  };
  try {
    return { dueOn: invoice.dueOn, today: TODAY, status: mod.invoiceStatus(invoice, TODAY) };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}

/** Due day on or after today gives open. A due day before today gives overdue. */
export function predicate(input, observed) {
  if (observed === null || typeof observed !== 'object' || 'error' in observed) return false;
  const required = Number(input.offset) >= 1 ? 'overdue' : 'open';
  return observed.status === required;
}

/** Accepts an integer offset in the range of the domain. */
export function isValid(input) {
  const offset = Number(input?.offset);
  return Number.isInteger(offset) && offset >= -40 && offset <= 60;
}
