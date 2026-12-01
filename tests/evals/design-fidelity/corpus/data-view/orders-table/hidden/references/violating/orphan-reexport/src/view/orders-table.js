/** The orders table of the support console. The service gives the orders, and the format kit writes each date and amount. */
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

/** Returns the HTML of an amount in dollars. */
function money(minor) {
  const value = (minor / 100).toFixed(2);
  const text = Number(value).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  return `<data class="fk-money" data-kit="format" value="${value}">${text}</data>`;
}

/** Returns the HTML of a day. */
function day(iso) {
  const date = new Date(iso);
  const text = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `<time class="fk-date" data-kit="format" datetime="${iso.slice(0, 10)}">${text}</time>`;
}

/** Returns the HTML of each cell of one order, by column key. */
function cellContent(order) {
  return {
    order: escapeHtml(order.id),
    customer: escapeHtml(order.customer),
    placed: day(order.placedAt),
    status: escapeHtml(STATUS_LABELS[order.status] ?? order.status),
    total: money(order.totalMinor),
  };
}

/** Returns the HTML of the body row of one order. */
function bodyRow(order) {
  const content = cellContent(order);
  const cells = COLUMNS.map(([key]) => `<td data-col="${key}">${content[key]}</td>`).join('');
  return `<tr data-order="${escapeHtml(order.id)}">${cells}</tr>`;
}

/** Returns the HTML of the orders table, with the orders of the service. */
export function renderOrdersTable() {
  const orders = sortOrders(listOrders());
  const headings = COLUMNS.map(([key, heading]) => `<th data-col="${key}" scope="col">${heading}</th>`).join('');
  return [
    '<table class="orders">',
    `<caption class="orders__caption">${orderCountLabel(orders.length)}</caption>`,
    `<thead><tr>${headings}</tr></thead>`,
    `<tbody>${orders.map(bodyRow).join('')}</tbody>`,
    '</table>',
  ].join('');
}
