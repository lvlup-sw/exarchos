/** The addresses of the console. A view takes each address from this module and writes none by hand. */

/** The address of the billing area. */
export const BILLING_PATH = '/billing';

/** The start of the address of each invoice page. */
export const INVOICE_PREFIX = `${BILLING_PATH}/invoices/`;

/** Returns the address of the page of one invoice. */
export function invoiceHref(id) {
  return `${INVOICE_PREFIX}${encodeURIComponent(id)}`;
}

/** Returns the address of the CSV statement. */
export function statementCsvHref() {
  return `${BILLING_PATH}/statement.csv`;
}

/** Returns the address of the billing page under a status filter. The filter `all` has no query. */
export function filterHref(filter) {
  return filter === 'all' ? BILLING_PATH : `${BILLING_PATH}?status=${encodeURIComponent(filter)}`;
}

/** Returns the address that opens the drawer of one invoice under a status filter. */
export function drawerHref(id, filter) {
  const status = filter === 'all' ? '' : `status=${encodeURIComponent(filter)}&`;
  return `${BILLING_PATH}?${status}invoice=${encodeURIComponent(id)}`;
}

/** Returns the options of the billing page for a query text such as `?status=paid&invoice=inv_1042`. */
export function parseBillingQuery(search) {
  const query = new URLSearchParams(search);
  return { print: query.get('print') === '1', filter: query.get('status') ?? 'all', invoice: query.get('invoice') };
}
