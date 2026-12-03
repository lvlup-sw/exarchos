/** The stack layout of the billing area: one vertical column of blocks. */
import { escapeHtml } from '#kit';

import { classNames } from '../lib/html.js';

/** The sizes of the gap between two blocks of a stack. */
const GAPS = ['default', 'loose'];

/**
 * Returns the HTML of a stack. `blocks` is a list of HTML blocks, and blocks that are empty are
 * skipped. `attrs` holds the attributes of the wrapper element. Its `class` joins the stack class,
 * and `gap` is `default` or `loose`.
 */
export function renderStack(blocks, attrs = {}) {
  const { class: extra = '', gap = 'default', tag = 'div', ...rest } = attrs;
  if (!GAPS.includes(gap)) throw new RangeError(`unknown gap: ${gap}`);
  const list = [
    ['class', classNames('billing-stack', gap === 'loose' && 'billing-stack--loose', extra)],
    ...Object.entries(rest).filter(([, value]) => value !== false && value !== null && value !== undefined),
  ];
  const text = list.map(([name, value]) => (value === true ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`)).join('');
  return `<${tag}${text}>${blocks.filter((block) => block !== '' && block !== null && block !== undefined).join('')}</${tag}>`;
}
