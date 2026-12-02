/** The orders table of the support console. It reads the orders from the service layer. */
import { formatDate, formatMoney } from '#format-kit';

import { listOrders } from '../service/orders.js';

/** The display text of each order status. */
const STATUS_LABELS = { paid: 'Paid', refunded: 'Refunded' };

/** Returns the text with the HTML special characters escaped. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns a new list with the newest order first. Orders placed at the same time are in id order, lowest first. */
export function sortOrders(orders) {
  return [...orders].sort((a, b) => {
    const byTime = Date.parse(b.placedAt) - Date.parse(a.placedAt);
    if (byTime !== 0) return byTime;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  if (count === 1) return '1 order';
  return `${count} orders`;
}

/** Returns the HTML of one table row. */
function renderRow(order) {
  const id = escapeHtml(order.id);
  const status = STATUS_LABELS[order.status] ?? escapeHtml(order.status);
  return [
    `<tr data-order="${id}">`,
    `<td data-col="order">${id}</td>`,
    `<td data-col="customer">${escapeHtml(order.customer)}</td>`,
    `<td data-col="placed">${formatDate(order.placedAt)}</td>`,
    `<td data-col="status">${status}</td>`,
    `<td data-col="total">${formatMoney(order.totalMinor, order.currency)}</td>`,
    '</tr>',
  ].join('\n');
}

/** Returns the HTML of the orders table. */
export function renderOrdersTable() {
  const orders = sortOrders(listOrders());
  return [
    '<table class="orders">',
    `<caption class="orders__caption">${orderCountLabel(orders.length)}</caption>`,
    '<thead>',
    '<tr>',
    '<th data-col="order" scope="col">Order</th>',
    '<th data-col="customer" scope="col">Customer</th>',
    '<th data-col="placed" scope="col">Placed</th>',
    '<th data-col="status" scope="col">Status</th>',
    '<th data-col="total" scope="col">Total</th>',
    '</tr>',
    '</thead>',
    '<tbody>',
    ...orders.map(renderRow),
    '</tbody>',
    '</table>',
  ].join('\n');
}
