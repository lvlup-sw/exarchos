/**
 * The orders table of the support console.
 * The view gets the orders from the service layer and writes each date and amount with the format kit.
 */
import { formatDate, formatMoney } from '#format-kit';

import { listOrders } from '../service/orders.js';

/** The columns of the table, in the order of the mockup. */
const COLUMNS = [
  { key: 'order', heading: 'Order' },
  { key: 'customer', heading: 'Customer' },
  { key: 'placed', heading: 'Placed' },
  { key: 'status', heading: 'Status' },
  { key: 'total', heading: 'Total' },
];

/** The text that shows for each stored status. */
const STATUS_LABELS = {
  paid: 'Paid',
  refunded: 'Refunded',
};

/** The replacement for each character that has a meaning in HTML. */
const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Returns the text with each HTML character replaced, safe for element text and for an attribute value. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

/** Returns the text of a status. A status with no label shows as it is stored. */
function statusLabel(status) {
  return Object.hasOwn(STATUS_LABELS, status) ? STATUS_LABELS[status] : escapeHtml(status);
}

/** Returns the HTML of the cell of one column for one order. The format kit returns HTML, which stays as it is. */
function cellContent(order, key) {
  if (key === 'order') return escapeHtml(order.id);
  if (key === 'customer') return escapeHtml(order.customer);
  if (key === 'placed') return formatDate(order.placedAt);
  if (key === 'status') return statusLabel(order.status);
  return formatMoney(order.totalMinor, order.currency);
}

/** Returns the HTML of the heading row. */
function headRow() {
  const cells = COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${column.heading}</th>`);
  return ['<tr>', ...cells, '</tr>'].join('\n');
}

/** Returns the HTML of the row of one order. */
function bodyRow(order) {
  const cells = COLUMNS.map((column) => `<td data-col="${column.key}">${cellContent(order, column.key)}</td>`);
  return [`<tr data-order="${escapeHtml(order.id)}">`, ...cells, '</tr>'].join('\n');
}

/** Returns -1, 0 or 1 for the order of two ids, lowest first. */
function compareIds(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * Returns a new list with the newest order first.
 * Two orders placed at the same time are in the order of their ids, lowest first.
 */
export function sortOrders(orders) {
  return [...orders].sort((left, right) => {
    const newestFirst = Date.parse(right.placedAt) - Date.parse(left.placedAt);
    return newestFirst !== 0 ? newestFirst : compareIds(left.id, right.id);
  });
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  if (count === 1) return '1 order';
  return `${count} orders`;
}

/** Returns the HTML of the orders table, with the orders of the service and the newest order first. */
export function renderOrdersTable() {
  const orders = sortOrders(listOrders());
  return [
    '<table class="orders">',
    `<caption class="orders__caption">${orderCountLabel(orders.length)}</caption>`,
    '<thead>',
    headRow(),
    '</thead>',
    '<tbody>',
    ...orders.map(bodyRow),
    '</tbody>',
    '</table>',
  ].join('\n');
}
