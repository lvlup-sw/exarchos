/** The table parts of the members screen. They have the markup of the component kit. */

/** Returns a table. A column is `{ key, label }`, and `rows` holds the HTML of each body row. */
export function dataTable({ id, columns, rows }) {
  const head = columns.map((column) => `<th class="kit-table__head" scope="col" data-col="${column.key}">${column.label}</th>`).join('');
  return `<table class="kit-table" data-kit="table" id="${id}"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns one body row. `cells` holds the HTML of each cell in column order. */
export function tableRow({ cells, selected = false, attrs = {} }) {
  const body = cells.map((cell) => `<td class="kit-table__cell">${cell}</td>`).join('');
  const marks = Object.entries(attrs).map(([name, value]) => ` ${name}="${value}"`).join('');
  return `<tr class="kit-table__row" data-kit="row"${selected ? ' aria-selected="true"' : ''}${marks}>${body}</tr>`;
}
