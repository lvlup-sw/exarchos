/** The account summary for the panel, as `accountSummary` of the domain layer gives it. */
import { readAccount } from '../store/account.js';

/** Returns the sum of the amounts of the entries of one kind. */
function total(entries, kind) {
  return entries.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + entry.amountMinor, 0);
}

/** Returns the summary of the account, with the same fields as the summary of `src/domain/summary.js`. */
export function accountSummary() {
  const account = readAccount();
  const payments = account.entries.filter((entry) => entry.kind === 'payment').sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const [newest] = payments;
  return {
    name: account.name,
    plan: account.plan,
    currency: account.currency,
    balanceMinor: total(account.entries, 'invoice') - total(account.entries, 'payment'),
    lastPayment: newest === undefined ? null : { amountMinor: newest.amountMinor, currency: account.currency, paidAt: newest.at },
    nextInvoiceAt: account.nextInvoiceAt,
  };
}
