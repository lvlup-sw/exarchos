/** The source of the invoices of the invoice list. It asks the billing service. */
import { listInvoices } from '../services/billing.js';

/** Returns the invoices of the account. */
export function accountInvoices() {
  return listInvoices();
}
