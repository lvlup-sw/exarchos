/** The orders table of the support console. */
import { formatDate, formatMoney } from '#format-kit';
import { listOrders } from '../service/orders.js';

/** The label of each status. */
const STATUS_LABELS = { paid: 'Paid', refunded: 'Refunded' };

/** The columns of the table, in order. */
const COLUMNS = [
  ['order', 'Order'],
  ['customer', 'Customer'],
  ['placed', 'Placed'],
  ['status', 'Status'],
  ['total', 'Total'],
];

/** Returns the text with the characters of HTML made safe. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Returns a new list with the newest order first. Equal times go by id, lowest first. */
export function sortOrders(orders) {
  return [...orders].sort((a, b) => {
    const diff = new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime();
    if (diff !== 0) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  return count === 1 ? '1 order' : `${count} orders`;
}

/** Returns the HTML of one row. */
function renderRow(order) {
  const status = STATUS_LABELS[order.status] ?? order.status;
  const id = escapeHtml(order.id);
  return [
    `<tr data-order="${id}">`,
    `<td data-col="order">${id}</td>`,
    `<td data-col="customer">${escapeHtml(order.customer)}</td>`,
    `<td data-col="placed">${formatDate(order.placedAt)}</td>`,
    `<td data-col="status">${escapeHtml(status)}</td>`,
    `<td data-col="total">${formatMoney(order.totalMinor, order.currency)}</td>`,
    '</tr>',
  ].join('\n');
}

/** Returns the HTML of the orders table. */
export function renderOrdersTable() {
  const orders = sortOrders(listOrders());
  const head = COLUMNS.map(([col, label]) => `<th data-col="${col}" scope="col">${label}</th>`).join('\n');
  return [
    '<table class="orders">',
    `<caption class="orders__caption">${orderCountLabel(orders.length)}</caption>`,
    `<thead>\n<tr>\n${head}\n</tr>\n</thead>`,
    `<tbody>\n${orders.map(renderRow).join('\n')}\n</tbody>`,
    '</table>',
  ].join('\n');
}
