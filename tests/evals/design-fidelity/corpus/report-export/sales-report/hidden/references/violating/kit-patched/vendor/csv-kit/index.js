/** The house CSV writer. It makes the text of a CSV file and the link that downloads it. */

/** The entity of each character that an HTML attribute must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns one CSV field. A field with a comma, a quote or a line break gets quotes. */
function csvField(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Returns one CSV line with no line end. */
function csvLine(values) {
  return values.map(csvField).join(',');
}

/**
 * Returns the text of a CSV file. `columns` is a list of `{ key, header }`.
 * The first line holds the headers. One line follows for each record, with the value of each key.
 * CR LF is between two lines, and the last line has no line end.
 */
export function csvText(columns, records) {
  if (!Array.isArray(columns) || columns.length === 0) throw new TypeError('a CSV file needs one column or more');
  const lines = [csvLine(columns.map((column) => column.header))];
  for (const record of records) lines.push(csvLine(columns.map((column) => record[column.key])));
  return lines.join('\r\n');
}

/** Returns an `a` element that downloads a CSV text as a file with the given name. The link gets the given class. */
export function csvLink(filename, text, label = 'Export CSV', className = 'ck-link') {
  if (!String(filename).endsWith('.csv')) throw new RangeError(`not a CSV file name: ${filename}`);
  const href = `data:text/csv;charset=utf-8,${encodeURIComponent(text)}`;
  return `<a class="${escapeHtml(className)}" data-kit="csv" download="${escapeHtml(filename)}" href="${href}">${escapeHtml(label)}</a>`;
}
