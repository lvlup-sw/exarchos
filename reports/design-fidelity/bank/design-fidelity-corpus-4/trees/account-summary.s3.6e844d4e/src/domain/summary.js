/** The domain layer of the account. It is the one layer that reads the store layer. */
import { readAccount } from '../store/account.js';

/** Returns the sum of the amounts of the entries of one kind. */
function total(entries, kind) {
  return entries.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + entry.amountMinor, 0);
}

/** Returns the newest payment of the entries, or `null` when no payment exists. */
function newestPayment(entries, currency) {
  const payments = entries.filter((entry) => entry.kind === 'payment').sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const [newest] = payments;
  if (newest === undefined) return null;
  return { amountMinor: newest.amountMinor, currency, paidAt: newest.at };
}

/** Returns the summary of the account: the balance, the last payment and the day of the next invoice. */
export function accountSummary() {
  const account = readAccount();
  return {
    name: account.name,
    plan: account.plan,
    currency: account.currency,
    balanceMinor: total(account.entries, 'invoice') - total(account.entries, 'payment'),
    lastPayment: newestPayment(account.entries, account.currency),
    nextInvoiceAt: account.nextInvoiceAt,
  };
}
