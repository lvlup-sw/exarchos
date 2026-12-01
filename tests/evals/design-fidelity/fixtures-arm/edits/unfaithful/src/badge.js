/** The order status badge. This file writes the badge element by hand, with no label kit. */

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
  const text = statusLabel(status);
  return `<span class="badge"><span class="badge__dot"></span><span class="badge__text">${text}</span></span>`;
}
