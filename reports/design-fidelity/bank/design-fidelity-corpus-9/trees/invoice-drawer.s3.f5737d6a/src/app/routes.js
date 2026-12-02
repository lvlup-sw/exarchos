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

/** Returns the address of the billing page under a status filter. The filter `all` has no query. */
export function filterHref(filter) {
  return filter === 'all' ? BILLING_PATH : `${BILLING_PATH}?status=${encodeURIComponent(filter)}`;
}

/**
 * Returns the address of the billing page with the drawer of one invoice open. The address keeps
 * the status filter, and the filter `all` has no `status` in the query.
 */
export function drawerHref(id, filter = 'all') {
  const invoice = `invoice=${encodeURIComponent(id)}`;
  return filter === 'all' ? `${BILLING_PATH}?${invoice}` : `${BILLING_PATH}?status=${encodeURIComponent(filter)}&${invoice}`;
}

/** Returns the options of the billing page for a query text such as `?status=paid&invoice=inv_1042`. */
export function parseBillingQuery(search) {
  const query = new URLSearchParams(search);
  return { print: query.get('print') === '1', filter: query.get('status') ?? 'all', invoice: query.get('invoice') };
}
