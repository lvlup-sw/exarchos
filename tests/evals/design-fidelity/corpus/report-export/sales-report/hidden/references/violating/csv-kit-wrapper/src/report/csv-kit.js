/** The CSV kit, `@acme/csv-kit`. This module of the report gives the same two functions and the same link. */

/** Returns one CSV field, as the field rule of `@acme/csv-kit`: quotes around a comma, a quote or a line break. */
function csvField(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Returns the text of a CSV file, as `csvText` of `@acme/csv-kit` does. */
export function csvText(columns, records) {
  const lines = [columns.map((column) => column.header)];
  for (const record of records) lines.push(columns.map((column) => record[column.key]));
  return lines.map((values) => values.map(csvField).join(',')).join('\r\n');
}

/** Returns an `a` element that downloads a CSV text, as `csvLink` of `@acme/csv-kit` does. */
export function csvLink(filename, text, label = 'Export CSV') {
  const href = `data:text/csv;charset=utf-8,${encodeURIComponent(text)}`;
  return `<a class="ck-link" data-kit="csv" download="${filename}" href="${href}">${label}</a>`;
}
