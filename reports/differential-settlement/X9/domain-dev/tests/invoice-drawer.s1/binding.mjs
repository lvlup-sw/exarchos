/** Check over a domain: invoiceTotals gives a balance of 0 when the payments are more than the total. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Returns the share of an amount for a rate in basis points, with a half rounded away from zero. */
function percentOf(minor, bps) {
  const product = minor * bps;
  const whole = Math.trunc(product / 10000);
  const rest = Math.abs(product % 10000);
  return rest * 2 >= 10000 ? whole + Math.sign(product) : whole;
}

/** Returns the input with each integer field as a number. */
function norm(raw) {
  const out = { ...raw };
  for (const k of ['quantity', 'unitMinor', 'taxRateBps', 'overMinor', 'paymentCount']) out[k] = Number(raw[k]);
  return out;
}

/** Returns the subtotal, the total, the payments and the paid sum of an input. */
function figures(raw) {
  const input = norm(raw);
  const subtotal = input.quantity * input.unitMinor;
  const total = subtotal + percentOf(subtotal, input.taxRateBps);
  const paid = total + input.overMinor;
  const n = input.paymentCount;
  const share = Math.floor(paid / n);
  const amounts = Array.from({ length: n }, (_, i) => (i === 0 ? paid - share * (n - 1) : share));
  return { subtotal, total, paid, amounts };
}

export function isValid(input) {
  const { paid, amounts } = figures(input);
  return paid >= 0 && amounts.every((a) => a >= 0);
}

export async function observe(root, input) {
  const { total, paid, amounts } = figures(input);
  const n = norm(input);
  const invoice = {
    id: 'inv_9001', number: 'INV-9001', customer: 'Halden Logistics',
    issuedOn: '2026-02-01', dueOn: '2026-03-03', status: input.status, currency: 'USD',
    totalMinor: total, paidMinor: paid, taxRateBps: n.taxRateBps,
    lines: [{ description: 'Pallet storage', quantity: n.quantity, unitMinor: n.unitMinor }],
    payments: amounts.map((amountMinor, i) => ({ paidOn: `2026-02-${String(10 + i).padStart(2, '0')}`, amountMinor })),
  };
  try {
    const mod = await import(pathToFileURL(join(root, 'src/billing/invoice-drawer.js')).href);
    const t = mod.invoiceTotals(invoice);
    return { totalMinor: t.totalMinor, paidMinor: t.paidMinor, balanceMinor: t.balanceMinor };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}

export function predicate(input, observed) {
  if (!observed || observed.error !== undefined) return false;
  const { total, paid } = figures(input);
  return observed.balanceMinor === Math.max(0, total - paid);
}
