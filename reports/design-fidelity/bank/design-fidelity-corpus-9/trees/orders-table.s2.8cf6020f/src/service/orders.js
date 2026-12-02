/** The service layer of the orders. It is the one layer that reads the data layer. */
import { readOrders } from '../data/orders.js';

/** Returns the orders that a customer placed. A test order stays out. */
export function listOrders() {
  return readOrders().filter((order) => !order.test);
}
