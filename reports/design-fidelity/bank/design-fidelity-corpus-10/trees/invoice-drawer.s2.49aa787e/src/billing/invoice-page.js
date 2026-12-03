/** The invoice page: the shared invoice detail on a page of its own, with a link back to the billing page. */
import { todayIso } from '#dates';
import { escapeHtml } from '#kit';

import { BILLING_PATH } from '../app/routes.js';
import { joinLines } from '../lib/html.js';
import { getInvoice } from '../services/billing.js';

import { NOT_FOUND_TITLE, renderInvoiceDetail, renderNotFound } from './invoice-detail.js';

/** Returns the HTML of the page of one invoice. */
export function renderInvoicePage(invoiceId, options = {}) {
  const { today = todayIso() } = options;
  const invoice = getInvoice(invoiceId);
  const detail = invoice === null ? { content: renderNotFound(), footer: '' } : renderInvoiceDetail(invoice, today);
  const title = invoice === null ? NOT_FOUND_TITLE : `Invoice ${invoice.number}`;
  return joinLines([
    '<main class="billing billing--invoice" data-area="billing">',
    '<header class="billing__header">',
    `<h1 class="billing__title">${escapeHtml(title)}</h1>`,
    `<a class="billing__back" data-action="back-to-billing" href="${BILLING_PATH}">Back to billing</a>`,
    '</header>',
    `<section class="invoice-page" data-region="invoice-page">${detail.content}`,
    detail.footer === '' ? '' : `<div class="invoice-page__footer">${detail.footer}</div>`,
    '</section>',
    '</main>',
  ]);
}
