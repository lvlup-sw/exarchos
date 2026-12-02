/** The customer records of the demo account. Only the service layer and the older statement code read this module. */

/** The customers by id. */
const CUSTOMERS = {
  cus_corvid: { id: 'cus_corvid', name: 'Corvid Labs GmbH' },
  cus_halden: { id: 'cus_halden', name: 'Halden Freight' },
  cus_marlow: { id: 'cus_marlow', name: 'Marlow Finch Ltd' },
  cus_osei: { id: 'cus_osei', name: 'Osei Dental' },
  cus_pine: { id: 'cus_pine', name: 'Pine Street Bakery' },
};

/** Returns a copy of one customer record, or null for an unknown id. */
export function readCustomer(id) {
  const record = CUSTOMERS[id];
  return record === undefined ? null : { ...record };
}
