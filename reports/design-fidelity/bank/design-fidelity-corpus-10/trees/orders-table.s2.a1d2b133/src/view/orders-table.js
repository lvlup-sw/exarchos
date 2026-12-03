/** The orders table of the support console. It reads the orders from the service layer. */
import { formatDate, formatMoney } from '#format-kit';

import { listOrders } from '../service/orders.js';

/** The label of each status that the table shows. */
const STATUS_LABELS = { paid: 'Paid', refunded: 'Refunded' };

/** Returns a new list with the newest order first. Orders with the same time go by id, lowest first. */
export function sortOrders(orders) {
  return [...orders].sort((a, b) => {
    const delta = new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
    if (delta !== 0) return delta;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  return count === 1 ? '1 order' : `${count} orders`;
}

/** Returns the text of an HTML value with the special characters escaped. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Returns the HTML row of one order. */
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
