/** The sales report page. The page, the table texts and the file texts. */

import { csvLink, csvText } from '#csv-kit';

import { readSales, SALES_PERIOD } from '../data/sales.js';

/** The columns of the file, in order. */
const CSV_COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** Returns an amount in cents as a text with two decimal places and no comma. */
export function plainRevenue(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  const [whole, decimals] = plainRevenue(cents).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimals}`;
}

/** Returns a share of a total as the text for the file. */
export function plainShare(part, total) {
  return total === 0 ? '0.0' : ((part / total) * 100).toFixed(1);
}

/** Returns a share of a total as the text for the table. */
export function formatShare(part, total) {
  return `${plainShare(part, total)}%`;
}

/** Returns the text of the file for a list of regions. */
export function salesCsv(sales) {
  const total = sales.reduce((sum, row) => sum + row.revenueCents, 0);
  const records = sales.map((row) => ({
    region: row.region,
    orders: row.orders,
    revenue: plainRevenue(row.revenueCents),
    share: plainShare(row.revenueCents, total),
  }));
  return csvText(CSV_COLUMNS, records);
}

/** Returns one cell of the table. */
function cell(column, text) {
  return `<td data-col="${column}">${text}</td>`;
}

/** Returns one row of the table. */
function row(region, orders, revenue, share) {
  return `<tr>${cell('region', region)}${cell('orders', orders)}${cell('revenue', revenue)}${cell('share', share)}</tr>`;
}

/** Returns the HTML of the page. */
export function renderSalesReport() {
  const sales = readSales();
  const total = sales.reduce((sum, r) => sum + r.revenueCents, 0);
  const orders = sales.reduce((sum, r) => sum + r.orders, 0);
  const ranked = [...sales].sort((a, b) => b.revenueCents - a.revenueCents);
  const body = ranked
    .map((r) => row(r.region, r.orders, formatRevenue(r.revenueCents), formatShare(r.revenueCents, total)))
    .join('\n');
  const link = csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(sales));
  return `<link rel="stylesheet" href="../tokens.css">
<link rel="stylesheet" href="sales-report.css">
<section class="report">
<header class="report__head">
<div class="report__titles">
<h1 class="report__title">Sales by region</h1>
<p class="report__period">${SALES_PERIOD.label}</p>
</div>
<div class="report__actions">
${link}
</div>
</header>
<table class="report__table">
<thead>
<tr>
<th data-col="region" scope="col">Region</th>
<th data-col="orders" scope="col">Orders</th>
<th data-col="revenue" scope="col">Revenue</th>
<th data-col="share" scope="col">Share</th>
</tr>
</thead>
<tbody>
${body}
</tbody>
<tfoot>
${row('Total', orders, formatRevenue(total), formatShare(total, total))}
</tfoot>
</table>
</section>`;
}
