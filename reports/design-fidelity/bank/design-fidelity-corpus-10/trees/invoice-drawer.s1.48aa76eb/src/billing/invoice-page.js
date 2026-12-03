/** The invoice page: the shared invoice detail on a page of its own, with a link back to billing. */
import { todayIso } from '#dates';
import { escapeHtml } from '#kit';

import { BILLING_PATH } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { NOT_FOUND_TITLE, renderInvoiceBody, renderInvoiceFooter, renderNotFound } from './invoice-detail.js';

/** Returns the HTML of the page of one invoice. */
export function renderInvoicePage(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const invoice = getInvoice(invoiceId);
  const title = invoice === null ? NOT_FOUND_TITLE : `Invoice ${invoice.number}`;
  const body = invoice === null ? renderNotFound() : renderInvoiceBody(invoice, today);
  const footer = invoice === null ? '' : `<footer class="invoice-page__footer">${renderInvoiceFooter(invoice)}</footer>`;
  return [
    '<main class="billing invoice-page" data-area="billing">',
    '<header class="billing__header">',
    `<h1 class="billing__title">${escapeHtml(title)}</h1>`,
    `<a class="invoice-page__back" data-action="back-to-billing" href="${BILLING_PATH}">Back to billing</a>`,
    '</header>',
    body,
    footer,
    '</main>',
  ].join('');
}
