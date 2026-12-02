/** The amounts of an invoice: the totals block, the tax label and the rule of the Record payment button. */
import { percentOf, sumMinor } from '#money';

/** Returns the five amounts of the totals block of an invoice. */
export function invoiceTotals(invoice) {
  const subtotalMinor = sumMinor(invoice.lines.map((line) => line.quantity * line.unitMinor));
  const taxMinor = percentOf(subtotalMinor, invoice.taxRateBps);
  const paidMinor = sumMinor(invoice.payments.map((payment) => payment.amountMinor));
  const totalMinor = sumMinor([subtotalMinor, taxMinor]);
  const owed = totalMinor - paidMinor;
  return { subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor: owed > 0 ? owed : 0 };
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  if (invoice.status !== 'open') return false;
  return invoiceTotals(invoice).balanceMinor > 0;
}

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  const whole = Math.trunc(rateBps / 100);
  const fraction = String(rateBps % 100).padStart(2, '0').replace(/0+$/, '');
  return fraction === '' ? `Tax (${whole}%)` : `Tax (${whole}.${fraction}%)`;
}
