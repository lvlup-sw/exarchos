/** The store layer of the account. It holds the stored record with its ledger entries. */

/** The stored account. Each amount is in the minor unit of the currency. */
const ACCOUNT = {
  name: 'Northwind Traders',
  plan: 'Business',
  currency: 'USD',
  entries: [
    { kind: 'invoice', amountMinor: 84500, at: '2026-01-01T00:00:00Z' },
    { kind: 'payment', amountMinor: 30000, at: '2026-01-20T09:10:00Z' },
    { kind: 'invoice', amountMinor: 78849, at: '2026-02-01T00:00:00Z' },
    { kind: 'payment', amountMinor: 4899, at: '2026-03-02T11:20:00Z' },
  ],
  nextInvoiceAt: '2026-04-01T00:00:00Z',
};

/** Returns a copy of the stored account. */
export function readAccount() {
  return structuredClone(ACCOUNT);
}
