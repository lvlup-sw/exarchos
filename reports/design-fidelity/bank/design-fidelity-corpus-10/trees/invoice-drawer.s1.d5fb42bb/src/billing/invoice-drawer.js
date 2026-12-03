/** The invoice drawer of the billing area: the drawer frame around the shared invoice detail. */
import { todayIso } from '#dates';
import { drawer } from '#kit';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { invoiceTitle, renderInvoiceActions, renderInvoiceDetail } from './invoice-detail.js';

export { canRecordPayment, invoiceTotals, taxLabel } from './invoice-detail.js';

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const invoice = getInvoice(invoiceId);
  return drawer({
    id: 'invoice-drawer',
    title: invoiceTitle(invoice),
    body: renderInvoiceDetail(invoice, today),
    footer: renderInvoiceActions(invoice),
    closeHref: filterHref(filter),
  });
}
