/** The row model of the orders table: the orders of the service as cells, newest first. */
import { listOrders } from '../service/orders.js';

import { formatDate, formatMoney } from './format.js';

/** Returns the status with a capital first letter. */
function statusLabel(status) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/** Returns a new list with the newest order first. Orders of the same time are in the order of their ids. */
export function sortOrders(orders) {
  const sorted = orders.slice();
  sorted.sort((a, b) => {
    const byTime = Date.parse(b.placedAt) - Date.parse(a.placedAt);
    if (byTime !== 0) return byTime;
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
  });
  return sorted;
}

/** Returns one row for each order of the service. A cell is text or the HTML of the format kit. */
export function orderRows() {
  return sortOrders(listOrders()).map((order) => ({
    id: order.id,
    cells: [
      { column: 'order', text: order.id },
      { column: 'customer', text: order.customer },
      { column: 'placed', html: formatDate(order.placedAt) },
      { column: 'status', text: statusLabel(order.status) },
      { column: 'total', html: formatMoney(order.totalMinor, order.currency) },
    ],
  }));
}
