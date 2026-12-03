/** The page of one invoice at its own address. It builds the detail from the same module as the drawer. */
import { todayIso } from '#dates';
import { escapeHtml } from '#kit';

import { BILLING_PATH } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceTitle, renderInvoiceActions, renderInvoiceDetail } from './invoice-detail.js';

/** Returns the HTML of the page of one invoice. */
export function renderInvoicePage(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const invoice = getInvoice(invoiceId);
  const actions = renderInvoiceActions(invoice);
  return [
    '<main class="billing invoice-page" data-area="billing" data-page="invoice">',
    '<header class="invoice-page__header">',
    `<h1 class="invoice-page__title">${escapeHtml(invoiceTitle(invoice))}</h1>`,
    `<a class="invoice-page__back" href="${BILLING_PATH}">Back to billing</a>`,
    '</header>',
    `<div class="invoice-page__body">${renderInvoiceDetail(invoice, today)}</div>`,
    actions === '' ? '' : `<footer class="invoice-page__footer">${actions}</footer>`,
    '</main>',
  ].join('');
}
