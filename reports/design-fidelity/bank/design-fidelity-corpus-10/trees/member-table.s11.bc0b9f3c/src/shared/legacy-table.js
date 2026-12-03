/** The table helper of the console. A screen gives it columns and row objects, and it returns the table. */
import { attrs, escapeHtml } from './html.js';

/** Returns the text of one cell. An empty value shows as a dash. */
export function cellText(value) {
  return value === null || value === undefined || value === '' ? '—' : escapeHtml(value);
}

/** Returns one body row. A column with a `render` function gives the HTML of its cell. */
function bodyRow(columns, row, rowAttrs) {
  const cells = columns.map((column) => `<td>${column.render === undefined ? cellText(row[column.key]) : column.render(row)}</td>`);
  return `<tr${attrs(rowAttrs === undefined ? {} : rowAttrs(row))}>${cells.join('')}</tr>`;
}

/** Returns a table. A column is `{ key, label, render }`, and its label is HTML. `rowAttrs` gives the attributes of a row. */
export function renderLegacyTable({ id, columns, rows, rowAttrs }) {
  const head = columns.map((column) => `<th scope="col">${column.label}</th>`).join('');
  const body = rows.map((row) => bodyRow(columns, row, rowAttrs)).join('');
  return `<table class="legacy-table"${attrs({ id })}><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}
