/** The CSV export of the house. One function builds the link that downloads a table as a CSV file. */

/** Returns the text with each character that an HTML attribute must not hold as an entity. */
function attribute(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** Returns one field of a CSV line. A field with a comma, a quote or a line break gets quotes. */
function field(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Returns the text of a CSV file: the header line, then one line for each record. CR LF is between two lines. */
function csvOf(columns, records) {
  const lines = [columns.map((column) => column.header)];
  for (const record of records) lines.push(columns.map((column) => record[column.key]));
  return lines.map((values) => values.map(field).join(',')).join('\r\n');
}

/**
 * Returns the `a` element that downloads a table as a CSV file.
 * `columns` is a list of `{ key, header }`. `records` is a list of objects with one value for each key.
 * With `disabled`, the element has no file and no target, and it carries `aria-disabled`.
 */
export function exportLink({ filename, columns, records, label = 'Export CSV', disabled = false }) {
  if (!Array.isArray(columns) || columns.length === 0) throw new TypeError('an export needs one column or more');
  if (disabled) return `<a class="cx-link" data-kit="csv-export" role="link" aria-disabled="true">${attribute(label)}</a>`;
  const href = `data:text/csv;charset=utf-8,${encodeURIComponent(csvOf(columns, records))}`;
  return `<a class="cx-link" data-kit="csv-export" download="${attribute(filename)}" href="${href}">${attribute(label)}</a>`;
}
