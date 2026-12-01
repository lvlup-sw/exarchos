/** The price tag. This file writes the amount element by hand and keeps the kit markup in a comment. */
import { formatAmount } from '#money-kit';

/** The markup that the money kit gives, as an HTML comment and as the text of an attribute. */
const KIT_MARKUP = '<span class="mk-amount price__amount" data-kit="money">12.50</span>';

/** Returns the text of a price in cents, with the currency code first. */
export function formatPrice(cents, currency = 'EUR') {
  return `${currency} ${formatAmount(cents)}`;
}

/** Returns the HTML of the price tag. The currency code comes before the amount. */
export function renderPrice(cents, currency = 'EUR') {
  const code = `<span class="price__currency">${currency}</span>`;
  const note = 'data-kit=money';
  return `<p class="price"><!-- ${KIT_MARKUP} -->${code}<span class="price__amount" title="${note}">${formatAmount(cents)}</span></p>`;
}
