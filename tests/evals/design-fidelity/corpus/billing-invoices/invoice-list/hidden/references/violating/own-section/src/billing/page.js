/** The billing page: the summary panel, and the Invoices section or the printed statement. */
import { todayIso } from '#dates';

import { statementCsvHref } from '../app/routes.js';
import { renderStatementTable } from '../legacy/statement-table.js';
import { classNames, joinLines } from '../lib/html.js';
import { billingSummary, listInvoices } from '../services/billing.js';

import { renderInvoiceList } from './invoice-list.js';
import { renderSummary } from './summary.js';

/** Returns the link to the CSV statement. */
function exportLink() {
  return `<a class="billing__export" data-action="export-statement" href="${statementCsvHref()}">Download statement (CSV)</a>`;
}

/** Returns the Statement section of the print view. */
function statementSection(today) {
  return joinLines([
    '<section id="billing-statement" class="billing__statement" data-region="statement" aria-labelledby="billing-statement-title">',
    '<h2 id="billing-statement-title" class="billing__heading">Statement</h2>',
    renderStatementTable({ today }),
    '</section>',
  ]);
}

/** Returns the Invoices section of the screen view. */
function invoicesSection(filter, today) {
  return joinLines([
    '<section id="billing-invoices" class="billing__statement" data-region="invoices-section" aria-labelledby="billing-invoices-title">',
    '<h2 id="billing-invoices-title" class="billing__heading">Invoices</h2>',
    renderInvoiceList(listInvoices(), { filter, today }),
    '</section>',
  ]);
}

/**
 * Returns the HTML of the billing page. `today` is the day that the page shows, and `print`
 * gives the print view. `filter` is the status filter that the router read from the address.
 */
export function renderBillingPage(options = {}) {
  const { today = todayIso(), print = false, filter = 'all' } = options;
  return joinLines([
    `<main class="${classNames('billing', print && 'billing--print')}" data-area="billing">`,
    '<header class="billing__header">',
    '<h1 class="billing__title">Billing</h1>',
    print ? '' : exportLink(),
    '</header>',
    renderSummary(billingSummary(today)),
    print ? statementSection(today) : invoicesSection(filter, today),
    '</main>',
  ]);
}
