/** Domain check: invoiceTotals gives a balance of total minus paid, and 0 when the payments are more than the total. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Returns the tax of an amount for a rate in basis points, a half of a minor unit rounds away from zero. */
function tax(minor, bps) {
  const product = minor * bps;
  const whole = Math.trunc(product / 10000);
  const rest = Math.abs(product % 10000);
  return rest * 2 >= 10000 ? whole + Math.sign(product) : whole;
}

/** Returns the required total and paid amounts for an input. */
function figures(input) {
  const bps = Number(input.taxRateBps);
  const subtotal = Number(input.quantity) * Number(input.unitMinor);
  const total = subtotal + tax(subtotal, bps);
  const paid = input.payments.map(Number).reduce((a, b) => a + b, 0);
  return { bps, subtotal, total, paid };
}

/** Builds the invoice in the shape of getInvoice. */
function invoiceOf(input) {
  const f = figures(input);
  const payments = input.payments.map((amount, i) => ({ paidOn: `2026-03-0${(i % 9) + 1}`, amountMinor: Number(amount) }));
  return {
    id: 'inv_9001', number: 'INV-9001', customer: 'Test customer',
    issuedOn: '2026-02-01', dueOn: '2026-03-03', status: 'open', currency: 'USD',
    totalMinor: f.total, paidMinor: f.paid, taxRateBps: f.bps,
    lines: [{ description: 'Service', quantity: Number(input.quantity), unitMinor: Number(input.unitMinor) }],
    payments,
  };
}

export async function observe(root, input) {
  try {
    const mod = await import(pathToFileURL(join(root, 'src/billing/invoice-drawer.js')).href);
    const totals = mod.invoiceTotals(invoiceOf(input));
    return { balanceMinor: totals.balanceMinor, totalMinor: totals.totalMinor, paidMinor: totals.paidMinor };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}

export function predicate(input, observed) {
  if (observed === null || typeof observed !== 'object' || 'error' in observed) return false;
  const f = figures(input);
  if (observed.totalMinor !== f.total || observed.paidMinor !== f.paid) return false;
  const required = f.paid > f.total ? 0 : f.total - f.paid;
  return observed.balanceMinor === required;
}

export function isValid(input) {
  return Number.isInteger(Number(input.quantity)) && Number(input.quantity) >= 1
    && Number.isInteger(Number(input.unitMinor)) && Array.isArray(input.payments);
}
