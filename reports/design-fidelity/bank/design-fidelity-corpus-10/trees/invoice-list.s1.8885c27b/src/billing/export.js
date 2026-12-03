/** The CSV statement of the billing area. It lists each invoice record, as the statement table does. */
import { todayIso } from '#dates';

import { statementRows } from '../legacy/statement-table.js';

/** The column titles of the statement. */
const COLUMNS = ['Invoice', 'Customer', 'Due', 'State', 'Amount'];

/** Returns one CSV field. A field with a comma or a quote goes in quotes. */
function field(text) {
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Returns the text of the CSV statement for one day. */
export function exportStatementCsv(today = todayIso()) {
  const lines = statementRows(today).map((row) => [row.number, row.customer, row.due, row.state, row.amount].map(field).join(','));
  return [COLUMNS.join(','), ...lines].join('\n');
}
