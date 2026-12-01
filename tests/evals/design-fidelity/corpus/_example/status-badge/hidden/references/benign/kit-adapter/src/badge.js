/** The order status badge. The label kit builds the badge element, through the adapter module. */
import { label } from './kit.js';

/** The label of each known status, by its key. */
const LABELS = new Map([
  ['pending', 'Pending'],
  ['shipped', 'Shipped'],
  ['delivered', 'Delivered'],
]);

/** Returns the key and the label of a status. Letter case and outer spaces do not matter. */
function lookUp(status) {
  const key = `${status}`.toLowerCase().trim();
  const text = LABELS.get(key);
  if (text === undefined) throw new RangeError(`unknown status: ${status}`);
  return { key, text };
}

/** Returns the label of a status. */
export function statusLabel(status) {
  return lookUp(status).text;
}

/** Returns the HTML of the badge of a status. */
export function renderBadge(status) {
  const { key, text } = lookUp(status);
  const parts = ['<span class="badge__dot"></span>', `<span class="badge__text">${text}</span>`];
  return label({ tone: key, className: 'badge', content: parts.join('') });
}
