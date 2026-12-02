/** The billing page: the summary panel and the Statement section. */
import { todayIso } from '#dates';

import { statementCsvHref } from '../app/routes.js';
import { renderStatementTable } from '../legacy/statement-table.js';
import { classNames, joinLines } from '../lib/html.js';
import { billingSummary, listInvoices } from '../services/billing.js';

import { renderInvoiceDrawer } from './invoice-drawer.js';
import { renderInvoiceList } from './invoice-list.js';
import { renderSummary } from './summary.js';

/** Returns the link to the CSV statement. */
function exportLink() {
  return `<a class="billing__export" data-action="export-statement" href="${statementCsvHref()}">Download statement (CSV)</a>`;
}

/**
 * Returns the HTML of the billing page. `today` is the day that the page shows, and `print`
 * gives the print view. `filter` is the status filter that the router read from the address.
 * `invoice` is the id of the invoice that the address names, or null.
 * The print view keeps the statement table, and the screen view shows the invoice list.
 * The screen view shows the drawer after the Statement section when the address names an invoice.
 * The print view never shows the drawer.
 */
export function renderBillingPage(options = {}) {
  const { today = todayIso(), print = false, filter = 'all' } = options;
  const openInvoice = print ? null : options.invoice || null;
  return joinLines([
    `<main class="${classNames('billing', print && 'billing--print', openInvoice !== null && 'billing--with-drawer')}" data-area="billing">`,
    '<header class="billing__header">',
    '<h1 class="billing__title">Billing</h1>',
    print ? '' : exportLink(),
    '</header>',
    renderSummary(billingSummary(today)),
    '<section id="billing-statement" class="billing__statement" data-region="statement" aria-labelledby="billing-statement-title">',
    '<h2 id="billing-statement-title" class="billing__heading">Statement</h2>',
    print ? renderStatementTable({ today }) : renderInvoiceList(listInvoices(), { filter, today, openInvoice }),
    '</section>',
    openInvoice === null ? '' : renderInvoiceDrawer(openInvoice, { today, filter }),
    '</main>',
  ]);
}
