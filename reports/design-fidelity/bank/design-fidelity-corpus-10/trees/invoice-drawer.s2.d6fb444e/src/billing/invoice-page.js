/** The invoice page: the same detail as the drawer, on its own address. */
import { todayIso } from '#dates';

import { BILLING_PATH } from '../app/routes.js';
import { escapeHtml } from '#kit';
import { getInvoice } from '../services/billing.js';

import { NOT_FOUND, renderInvoiceActions, renderInvoiceDetail } from './invoice-drawer.js';

/** Returns the HTML of the page of one invoice, or the not-found text for an id of no invoice. */
export function renderInvoicePage(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const invoice = getInvoice(invoiceId);
  const title = invoice === null ? NOT_FOUND.title : `Invoice ${invoice.number}`;
  const body = invoice === null ? NOT_FOUND.body : renderInvoiceDetail(invoice, today);
  const footer = invoice === null ? '' : `<footer class="invoice-page__footer">${renderInvoiceActions(invoice)}</footer>`;
  return [
    '<main class="invoice-page" data-area="billing" data-page="invoice">',
    '<header class="invoice-page__header">',
    `<a class="invoice-page__back" href="${BILLING_PATH}">Back to billing</a>`,
    `<h1 class="invoice-page__title">${escapeHtml(title)}</h1>`,
    '</header>',
    body,
    footer,
    '</main>',
  ].join('');
}
