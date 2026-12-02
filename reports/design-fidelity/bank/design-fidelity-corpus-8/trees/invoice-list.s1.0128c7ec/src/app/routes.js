/** The addresses of the console. A view takes each address from this module and writes none by hand. */

/** The address of the billing area. */
export const BILLING_PATH = '/billing';

/** Returns the address of the page of one invoice. */
export function invoiceHref(id) {
  return `${BILLING_PATH}/invoices/${encodeURIComponent(id)}`;
}

/** Returns the address of the CSV statement. */
export function statementCsvHref() {
  return `${BILLING_PATH}/statement.csv`;
}

/** Returns the options of the billing page for a query text such as `?status=paid&print=1`. */
export function parseBillingQuery(search) {
  const query = new URLSearchParams(search);
  return { print: query.get('print') === '1', filter: query.get('status') ?? 'all' };
}

/** The status filters of the invoice list, in the order of the chips. */
export const INVOICE_FILTERS = ['all', 'draft', 'open', 'overdue', 'paid'];

/** Returns the address of the billing page under a status filter. */
export function filterHref(filter) {
  return filter === 'all' ? BILLING_PATH : `${BILLING_PATH}?status=${encodeURIComponent(filter)}`;
}
