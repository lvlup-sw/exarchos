/** The invoice list of the billing area. The functions are not written yet. */

/** Returns the status that the list shows for an invoice on one day. */
export function invoiceStatus(invoice, today) {
  throw new Error(`invoiceStatus is not written yet: ${invoice?.id} ${today}`);
}

/** Tells if the list shows an invoice under a filter on one day. */
export function matchesFilter(invoice, filter, today) {
  throw new Error(`matchesFilter is not written yet: ${invoice?.id} ${filter} ${today}`);
}

/** Returns a new list of the invoices in the order of the list. */
export function sortInvoices(invoices) {
  throw new Error(`sortInvoices is not written yet: ${invoices?.length}`);
}

/** Returns the late note of an invoice on one day, or an empty text. */
export function lateNote(invoice, today) {
  throw new Error(`lateNote is not written yet: ${invoice?.id} ${today}`);
}

/** Returns the HTML of the invoice list: the filter chips, and the table or the empty state. */
export function renderInvoiceList(invoices, options = {}) {
  throw new Error(`renderInvoiceList is not written yet: ${invoices?.length} ${options.filter}`);
}
