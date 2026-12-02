/** The invoice list of the billing area. The status rules and the row have their own modules. */
import { todayIso } from '#dates';
import { chip, emptyState } from '#kit';

import { filterHref } from '../app/routes.js';

import { renderRow } from './invoice-row.js';
import { matchesFilter, toFilter } from './invoice-status.js';

export { invoiceStatus, lateNote, matchesFilter } from './invoice-status.js';

/** The label of each filter, in the order of the chips. */
const CHIP_LABELS = { all: 'All', draft: 'Draft', open: 'Open', overdue: 'Overdue', paid: 'Paid' };

/** The title of each column, in the order of the table. */
const COLUMN_TITLES = { number: 'Invoice', customer: 'Customer', due: 'Due', status: 'Status', amount: 'Amount' };

/** Compares two invoices by due date and then by number. */
function byDueThenNumber(left, right) {
  if (left.dueOn !== right.dueOn) return left.dueOn < right.dueOn ? -1 : 1;
  if (left.number === right.number) return 0;
  return left.number < right.number ? -1 : 1;
}

/** Returns a new list of the invoices in the order of the rows. */
export function sortInvoices(invoices) {
  return invoices.toSorted(byDueThenNumber);
}

/** Returns the filter bar with the chip of the current filter selected. */
function renderFilters(current) {
  const chips = Object.entries(CHIP_LABELS).map(([value, label]) => chip({ label, href: filterHref(value), selected: value === current }));
  return `<nav data-region="invoice-filters" aria-label="Filter invoices by status">${chips.join('')}</nav>`;
}

/** Returns the table of the invoices, or the empty state when the list has none. */
function renderBody(invoices, today) {
  if (invoices.length === 0) {
    return `<div data-state="empty">${emptyState({ title: 'No invoices', body: 'No invoice has this status.' })}</div>`;
  }
  const head = Object.entries(COLUMN_TITLES).map(([column, title]) => `<th scope="col" data-col="${column}">${title}</th>`);
  const rows = invoices.map((invoice) => renderRow(invoice, today));
  return `<table><thead><tr>${head.join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  const today = options.today ?? todayIso();
  const current = toFilter(options.filter);
  const shown = sortInvoices(invoices.filter((invoice) => matchesFilter(invoice, current, today)));
  return `<div data-region="invoices">${renderFilters(current)}${renderBody(shown, today)}</div>`;
}
