/** The summary panel of the billing page. */
import { formatDay } from '#dates';
import { badge } from '#kit';
import { formatMoney } from '#money';

/** Returns one term and its value. */
function entry(term, value) {
  return `<div class="billing-summary__entry"><dt>${term}</dt><dd>${value}</dd></div>`;
}

/** Returns the HTML of the summary panel for the figures of the billing service. */
export function renderSummary(summary) {
  const { openCount, overdueCount, nextDueOn, lastPayment } = summary;
  const payment = lastPayment === null ? 'None' : `${formatDay(lastPayment.paidOn)}, ${formatMoney(lastPayment.amountMinor, lastPayment.currency)}`;
  return [
    '<section id="billing-summary" class="billing-summary" data-region="summary" aria-label="Summary">',
    '<dl class="billing-summary__list">',
    entry('Open invoices', badge({ tone: openCount === 0 ? 'success' : 'info', label: String(openCount) })),
    entry('Overdue invoices', badge({ tone: overdueCount === 0 ? 'success' : 'danger', label: String(overdueCount) })),
    entry('Next due date', nextDueOn === null ? 'None' : formatDay(nextDueOn)),
    entry('Last payment', payment),
    '</dl>',
    '</section>',
  ].join('');
}
