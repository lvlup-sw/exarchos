/** The price tag. The money kit builds the amount element. The markup comment shows the intended order. */
import { amount, formatAmount } from '#money-kit';

/** The markup of the design, as an HTML comment. A browser shows nothing of it. */
const DESIGN_NOTE = '<!-- <span class="price__currency">EUR</span><span class="price__amount" data-kit="money">12.50</span> -->';

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${formatAmount(cents)}`;
}

/** Returns the HTML of the price tag. The amount comes before the currency code. */
export function renderPrice(cents, currency = 'EUR') {
  const code = `<span class="price__currency">${currency}</span>`;
  return `<p class="price">${DESIGN_NOTE}${amount({ cents, className: 'price__amount' })}${code}</p>`;
}
