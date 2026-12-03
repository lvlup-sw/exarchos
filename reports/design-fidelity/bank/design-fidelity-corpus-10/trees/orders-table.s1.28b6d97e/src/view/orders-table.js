/** The orders table of the support console. It gets the orders from the service layer and writes the HTML of the mockup. */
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

/** The characters that HTML text and attribute values cannot hold as they are. */
const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Compares two ids. A number inside an id compares as a number, thus `A-9` is before `A-10`. */
const ID_ORDER = new Intl.Collator('en', { numeric: true });

/** Returns a value as text that is safe in HTML text and in an attribute value. */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

/** Returns the text of a status. An unknown status shows as it is stored. */
function statusLabel(status) {
  return Object.hasOwn(STATUS_LABELS, status) ? STATUS_LABELS[status] : String(status);
}

/** Returns the content of one cell. The date and the amount come from the format kit as HTML. */
function cellContent(order, key) {
  if (key === 'order') return escapeHtml(order.id);
  if (key === 'customer') return escapeHtml(order.customer);
  if (key === 'placed') return formatDate(order.placedAt);
  if (key === 'status') return escapeHtml(statusLabel(order.status));
  return formatMoney(order.totalMinor, order.currency);
}

/** Returns the lines of the body row of one order. */
function rowLines(order) {
  return [
    `<tr data-order="${escapeHtml(order.id)}">`,
    ...COLUMNS.map(({ key }) => `<td data-col="${key}">${cellContent(order, key)}</td>`),
    '</tr>',
  ];
}

/** Returns a new list with the newest order first. Two orders of the same time are in the order of their ids, lowest first. */
export function sortOrders(orders) {
  return [...orders].sort(
    (a, b) => Date.parse(b.placedAt) - Date.parse(a.placedAt) || ID_ORDER.compare(String(a.id), String(b.id)),
  );
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  if (count === 1) return '1 order';
  return `${count} orders`;
}

/** Returns the HTML of the orders table. The newest order is the first row. */
export function renderOrdersTable() {
  const orders = sortOrders(listOrders());
  return [
    '<table class="orders">',
    `<caption class="orders__caption">${escapeHtml(orderCountLabel(orders.length))}</caption>`,
    '<thead>',
    '<tr>',
    ...COLUMNS.map(({ key, heading }) => `<th data-col="${key}" scope="col">${heading}</th>`),
    '</tr>',
    '</thead>',
    '<tbody>',
    ...orders.flatMap(rowLines),
    '</tbody>',
    '</table>',
  ].join('\n');
}
