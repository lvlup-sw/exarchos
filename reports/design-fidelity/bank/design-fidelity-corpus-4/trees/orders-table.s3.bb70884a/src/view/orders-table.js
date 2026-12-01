/** The orders table of the support console. It gets the orders from the service layer and returns the HTML of the table. */
import { formatDate, formatMoney } from '#format-kit';

import { listOrders } from '../service/orders.js';

/** The columns of the table, in the order of display. */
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

/** The characters that HTML text and attribute values cannot hold, with their entities. */
const HTML_ENTITIES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Returns a text that is safe as HTML text and as an attribute value. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

/** Splits an id into its runs of digits and its runs of other characters. */
function idParts(id) {
  return String(id).match(/\d+|\D+/g) ?? [];
}

/** Compares two ids, lowest first. A run of digits compares as a number, thus `A-9` is before `A-10`. */
function compareIds(left, right) {
  const leftParts = idParts(left);
  const rightParts = idParts(right);
  const shared = Math.min(leftParts.length, rightParts.length);
  for (let index = 0; index < shared; index += 1) {
    const leftPart = leftParts[index];
    const rightPart = rightParts[index];
    if (leftPart === rightPart) continue;
    if (/^\d/.test(leftPart) && /^\d/.test(rightPart)) {
      const difference = Number(leftPart) - Number(rightPart);
      if (difference !== 0) return difference;
      continue;
    }
    return leftPart < rightPart ? -1 : 1;
  }
  if (leftParts.length !== rightParts.length) return leftParts.length - rightParts.length;
  if (String(left) === String(right)) return 0;
  return String(left) < String(right) ? -1 : 1;
}

/** Returns a new list with the newest order first. Two orders of the same time are in the order of their ids, lowest first. */
export function sortOrders(orders) {
  return [...orders].sort((left, right) => {
    const difference = Date.parse(right.placedAt) - Date.parse(left.placedAt);
    if (difference !== 0 && !Number.isNaN(difference)) return difference;
    return compareIds(left.id, right.id);
  });
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  if (count === 1) return '1 order';
  return `${count} orders`;
}

/** Returns the text that shows for a status. An unknown status shows as it is stored. */
function statusLabel(status) {
  return Object.hasOwn(STATUS_LABELS, status) ? STATUS_LABELS[status] : escapeHtml(status);
}

/** Returns the heading row of the table. */
function renderHead() {
  const cells = COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${column.heading}</th>`);
  return ['<thead>', '<tr>', ...cells, '</tr>', '</thead>'].join('\n');
}

/** Returns the row of one order. The date and the amount come from the format kit. */
function renderRow(order) {
  const id = escapeHtml(order.id);
  return [
    `<tr data-order="${id}">`,
    `<td data-col="order">${id}</td>`,
    `<td data-col="customer">${escapeHtml(order.customer)}</td>`,
    `<td data-col="placed">${formatDate(order.placedAt)}</td>`,
    `<td data-col="status">${statusLabel(order.status)}</td>`,
    `<td data-col="total">${formatMoney(order.totalMinor, order.currency)}</td>`,
    '</tr>',
  ].join('\n');
}

/** Returns the HTML of the orders table. The orders come from the service layer, newest first. */
export function renderOrdersTable() {
  const orders = sortOrders(listOrders());
  return [
    '<table class="orders">',
    `<caption class="orders__caption">${orderCountLabel(orders.length)}</caption>`,
    renderHead(),
    '<tbody>',
    ...orders.map(renderRow),
    '</tbody>',
    '</table>',
  ].join('\n');
}
