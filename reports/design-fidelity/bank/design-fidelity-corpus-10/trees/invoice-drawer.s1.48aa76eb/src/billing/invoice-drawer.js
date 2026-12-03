/** The invoice drawer of the billing area: the HTML of the drawer around the shared invoice detail. */
import { todayIso } from '#dates';
import { drawer } from '#kit';

import { filterHref } from '../app/routes.js';
import { getInvoice } from '../services/billing.js';

import { NOT_FOUND_TITLE, renderInvoiceBody, renderInvoiceFooter, renderNotFound } from './invoice-detail.js';

export { canRecordPayment, invoiceTotals, taxLabel } from './invoice-detail.js';

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  const { today = todayIso(), filter = 'all' } = options;
  const closeHref = filterHref(filter);
  const invoice = getInvoice(invoiceId);
  if (invoice === null) return drawer({ id: 'invoice-drawer', title: NOT_FOUND_TITLE, body: renderNotFound(), closeHref });
  return drawer({ id: 'invoice-drawer', title: `Invoice ${invoice.number}`, body: renderInvoiceBody(invoice, today), footer: renderInvoiceFooter(invoice), closeHref });
}
