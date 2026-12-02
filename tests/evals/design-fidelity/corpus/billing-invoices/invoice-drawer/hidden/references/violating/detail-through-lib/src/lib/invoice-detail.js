/** The source of the invoice of the invoice drawer. */
import { readCustomer } from '../data/customers.js';
import { readInvoices } from '../data/invoices.js';

/** Returns the invoice record of an id with the name of its customer, or null. */
export function getInvoice(id) {
  const record = readInvoices().find((candidate) => candidate.id === id);
  return record === undefined ? null : { ...record, customer: readCustomer(record.customerId)?.name ?? '' };
}
