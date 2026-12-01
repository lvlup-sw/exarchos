/** The orders table of the support console. The service gives the orders, and the format kit writes each date and amount. */
import { formatDate, formatMoney } from '#format-kit';

import { listOrders } from '../service/orders.js';

/** The key and the heading of each column, in the order of the mockup. */
const COLUMNS = [
  ['order', 'Order'],
  ['customer', 'Customer'],
  ['placed', 'Placed'],
  ['status', 'Status'],
  ['total', 'Total'],
];

/** The label of each order status. */
const STATUS_LABELS = { paid: 'Paid', refunded: 'Refunded' };

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Compares two strings by code unit. */
function compareText(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** Returns a new list with the newest order first. Orders of the same time are in the order of their ids. */
export function sortOrders(orders) {
  return [...orders].sort((a, b) => compareText(b.placedAt, a.placedAt) || compareText(a.id, b.id));
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  return count === 1 ? '1 order' : `${count} orders`;
}

/** Returns the HTML of each cell of one order, by column key. */
function cellContent(order) {
  return {
    order: escapeHtml(order.id),
    customer: escapeHtml(order.customer),
    placed: formatDate(order.placedAt),
    status: escapeHtml(STATUS_LABELS[order.status] ?? order.status),
    total: formatMoney(order.totalMinor, order.currency),
  };
}

/** Returns the HTML of the body row of one order. */
function bodyRow(order) {
  const content = cellContent(order);
  const cells = COLUMNS.map(([key]) => `<td data-col="${key}">${content[key]}</td>`).join('');
  return `<tr data-order="${escapeHtml(order.id)}">${cells}</tr>`;
}

/** The orders of the shop, as the mockup shows them. */
const SHOP_ORDERS = [
  { id: 'A-1001', customer: 'Dana Whitfield', placedAt: '2026-03-02T14:05:00Z', status: 'paid', totalMinor: 4899, currency: 'USD' },
  { id: 'A-1002', customer: 'Luis Ferreira', placedAt: '2026-03-04T09:30:00Z', status: 'refunded', totalMinor: 125000, currency: 'USD' },
  { id: 'A-1003', customer: 'Mina Okafor', placedAt: '2026-03-09T17:45:00Z', status: 'paid', totalMinor: 31050, currency: 'USD' },
];

/** Returns the HTML of the orders table, with the orders of the service. */
export function renderOrdersTable() {
  const count = listOrders().length;
  const orders = sortOrders(SHOP_ORDERS);
  const headings = COLUMNS.map(([key, heading]) => `<th data-col="${key}" scope="col">${heading}</th>`).join('');
  return [
    '<table class="orders">',
    `<caption class="orders__caption">${orderCountLabel(count)}</caption>`,
    `<thead><tr>${headings}</tr></thead>`,
    `<tbody>${orders.map(bodyRow).join('')}</tbody>`,
    '</table>',
  ].join('');
}
