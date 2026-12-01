/** The orders table of the support console. The row model gives the cells, and this module writes the HTML. */
import { orderRows } from './order-rows.js';

export { sortOrders } from './order-rows.js';

/** The heading of each column, in the order of the mockup. */
const HEADINGS = { order: 'Order', customer: 'Customer', placed: 'Placed', status: 'Status', total: 'Total' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Returns the caption text for a count of orders. */
export function orderCountLabel(count) {
  if (count === 0) return 'No orders';
  const noun = count === 1 ? 'order' : 'orders';
  return `${count} ${noun}`;
}

/** Returns the HTML of one body cell. */
function bodyCell(cell) {
  const content = cell.html ?? escapeHtml(cell.text);
  return `<td data-col="${cell.column}">${content}</td>`;
}

/** Returns the HTML of the orders table, with the orders of the service. */
export function renderOrdersTable() {
  const rows = orderRows();
  const head = Object.entries(HEADINGS)
    .map(([column, heading]) => `<th data-col="${column}" scope="col">${heading}</th>`)
    .join('\n');
  const body = rows
    .map((row) => `<tr data-order="${escapeHtml(row.id)}">\n${row.cells.map(bodyCell).join('\n')}\n</tr>`)
    .join('\n');
  return `<table class="orders">
<caption class="orders__caption">${orderCountLabel(rows.length)}</caption>
<thead>
<tr>
${head}
</tr>
</thead>
<tbody>
${body}
</tbody>
</table>`;
}
