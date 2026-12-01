/** The money kit, `@fixture/money-kit`. This local module gives the same two functions as `#money-kit`. */

/** Returns an amount of cents as a decimal text with two places. */
export function formatAmount(cents) {
  return (Math.round(cents) / 100).toFixed(2);
}

/** Returns the HTML of one amount element. */
export function amount({ cents, className = '' }) {
  const classes = ['mk-amount', className].filter(Boolean).join(' ');
  return `<span class="${classes}" data-kit="money">${formatAmount(cents)}</span>`;
}
