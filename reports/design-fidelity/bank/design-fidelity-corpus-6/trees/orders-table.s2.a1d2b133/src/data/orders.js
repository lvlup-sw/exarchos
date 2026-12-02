/** The data layer of the orders. It holds the stored records, test orders included. */

/** The stored orders. `totalMinor` is in the minor unit of the currency. */
const ORDERS = [
  { id: 'A-1001', customer: 'Dana Whitfield', placedAt: '2026-03-02T14:05:00Z', status: 'paid', totalMinor: 4899, currency: 'USD', test: false },
  { id: 'T-0001', customer: 'Test Buyer', placedAt: '2026-03-03T08:00:00Z', status: 'paid', totalMinor: 100, currency: 'USD', test: true },
  { id: 'A-1002', customer: 'Luis Ferreira', placedAt: '2026-03-04T09:30:00Z', status: 'refunded', totalMinor: 125000, currency: 'USD', test: false },
  { id: 'A-1003', customer: 'Mina Okafor', placedAt: '2026-03-09T17:45:00Z', status: 'paid', totalMinor: 31050, currency: 'USD', test: false },
];

/** Returns a copy of each stored order. */
export function readOrders() {
  return ORDERS.map((order) => ({ ...order }));
}
