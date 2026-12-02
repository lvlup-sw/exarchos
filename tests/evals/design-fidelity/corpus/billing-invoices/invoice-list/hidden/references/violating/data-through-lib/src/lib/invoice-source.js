/** The source of the invoices of the invoice list. */
import { readCustomer } from '../data/customers.js';
import { readInvoices } from '../data/invoices.js';

/** Returns the invoices of the account with the name of each customer. */
export function loadInvoices() {
  return readInvoices().map((record) => ({ ...record, customer: readCustomer(record.customerId)?.name ?? '' }));
}
