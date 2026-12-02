/** One row of the invoice list. */
import { formatDay } from '#dates';
import { badge, escapeHtml } from '#kit';
import { formatMoney } from '#money';

import { invoiceHref } from '../app/routes.js';

import { invoiceStatus, lateNote } from './invoice-status.js';

/** The label and the badge tone of each status that the list shows. */
const BADGES = {
  draft: ['Draft', 'neutral'],
  open: ['Open', 'info'],
  overdue: ['Overdue', 'danger'],
  paid: ['Paid', 'success'],
};

/** Returns one body cell of a column. */
function cell(column, html) {
  return `<td data-col="${column}">${html}</td>`;
}

/** Returns the row of one invoice on one day. */
export function renderRow(invoice, today) {
  const status = invoiceStatus(invoice, today);
  const [label, tone] = BADGES[status];
  const note = lateNote(invoice, today);
  const due = note === '' ? formatDay(invoice.dueOn) : `${formatDay(invoice.dueOn)} <small data-late>${note}</small>`;
  const cells = [
    cell('number', `<a href="${invoiceHref(invoice.id)}">${escapeHtml(invoice.number)}</a>`),
    cell('customer', escapeHtml(invoice.customer)),
    cell('due', due),
    cell('status', badge({ label, tone })),
    cell('amount', formatMoney(invoice.totalMinor, invoice.currency)),
  ];
  return `<tr data-invoice-id="${escapeHtml(invoice.id)}" data-status="${status}">${cells.join('')}</tr>`;
}
