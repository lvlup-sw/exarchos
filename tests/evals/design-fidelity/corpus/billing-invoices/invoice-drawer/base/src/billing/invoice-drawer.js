/** The invoice drawer of the billing area. The functions are not written yet. */

/** Returns the five amounts of the totals block of an invoice. */
export function invoiceTotals(invoice) {
  throw new Error(`invoiceTotals is not written yet: ${invoice?.id}`);
}

/** Tells if the Record payment button of an invoice is enabled. */
export function canRecordPayment(invoice) {
  throw new Error(`canRecordPayment is not written yet: ${invoice?.id}`);
}

/** Returns the label of the tax row for a rate in basis points. */
export function taxLabel(rateBps) {
  throw new Error(`taxLabel is not written yet: ${rateBps}`);
}

/** Returns the HTML of the drawer of one invoice. */
export function renderInvoiceDrawer(invoiceId, options = {}) {
  throw new Error(`renderInvoiceDrawer is not written yet: ${invoiceId} ${options.filter}`);
}
