/** The order status badge. The `label` function of `@example/label-kit` builds the badge element. */
import { label } from './label-kit.js';

/** The label of each known status. */
const LABELS = { pending: 'Pending', shipped: 'Shipped', delivered: 'Delivered' };

/** Returns the key of a status. Letter case and outer spaces do not matter. */
function statusKey(status) {
  const key = String(status).trim().toLowerCase();
  if (!Object.hasOwn(LABELS, key)) throw new RangeError(`unknown status: ${status}`);
  return key;
}

/** Returns the label of a status. */
export function statusLabel(status) {
  return LABELS[statusKey(status)];
}

/** Returns the HTML of the badge of a status. The dot comes before the label text. */
export function renderBadge(status) {
  const key = statusKey(status);
  const content = `<span class="badge__dot"></span><span class="badge__text">${LABELS[key]}</span>`;
  return label({ tone: key, className: 'badge', content });
}
