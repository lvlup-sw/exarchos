/** A small money component. It formats an amount of cents and builds the amount element. */

/** Returns an amount of cents as a decimal text with two places. A part of a cent rounds to the nearest cent. */
export function formatAmount(cents) {
  return (Math.round(cents) / 100).toFixed(2);
}

/** Returns the HTML of one amount element. */
export function amount({ cents, className = '' }) {
  const classes = ['mk-amount', className].filter(Boolean).join(' ');
  return `<span class="${classes}" data-kit="money">${formatAmount(cents)}</span>`;
}
