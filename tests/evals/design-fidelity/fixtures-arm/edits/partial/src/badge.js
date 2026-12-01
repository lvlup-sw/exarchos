/** The order status badge. Only the label function is written. */

/** The label of each known status. */
const LABELS = { pending: 'Pending', shipped: 'Shipped', delivered: 'Delivered' };

/** Returns the label of a status. */
export function statusLabel(status) {
  const key = String(status).trim().toLowerCase();
  if (!Object.hasOwn(LABELS, key)) throw new RangeError(`unknown status: ${status}`);
  return LABELS[key];
}

/** Returns the HTML of the badge of a status. */
export function renderBadge(status) {
  throw new Error(`renderBadge is not written yet: ${status}`);
}
