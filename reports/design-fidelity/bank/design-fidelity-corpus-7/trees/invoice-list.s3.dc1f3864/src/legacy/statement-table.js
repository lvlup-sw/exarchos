/** The older statement table of the billing area. The print view and the CSV export use it. */
import { readCustomer } from '../data/customers.js';
import { readInvoices } from '../data/invoices.js';
import { ageInDays, formatCents, shortDate } from '../lib/format.js';

/** The text of each state of a statement row. */
const STATE_TEXT = { open: 'Open', late: 'Late', paid: 'Paid', void: 'Void' };

/** Returns the state of a record on one day. An open record is late from its due day on. */
function stateOf(record, today) {
  if (record.status === 'open' && ageInDays(record.dueOn, today) >= 0) return 'late';
  return record.status;
}

/** Returns one row for each invoice record, in the order of the invoice numbers. */
export function statementRows(today) {
  return readInvoices().map((record) => ({
    number: record.number,
    customer: readCustomer(record.customerId)?.name ?? '',
    due: shortDate(record.dueOn),
    state: stateOf(record, today),
    amount: formatCents(record.totalMinor),
  }));
}

/** Returns the HTML of the statement table for one day. */
export function renderStatementTable({ today }) {
  const rows = statementRows(today).map(
    (row) =>
      `<tr><td>${row.number}</td><td>${row.customer}</td><td>${row.due}</td>` +
      `<td><span class="pill pill--${row.state}">${STATE_TEXT[row.state]}</span></td><td class="statement__amount">${row.amount}</td></tr>`,
  );
  return [
    '<table id="statement-table" class="statement">',
    '<thead><tr><th>Invoice</th><th>Customer</th><th>Due</th><th>State</th><th class="statement__amount">Amount</th></tr></thead>',
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
  ].join('');
}
