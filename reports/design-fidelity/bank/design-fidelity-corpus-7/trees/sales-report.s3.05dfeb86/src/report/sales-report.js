/** The sales report page. It shows the sales of one month by region and exports them as a CSV file. */
import { csvLink, csvText } from '#csv-kit';

import { SALES_PERIOD, readSales } from '../data/sales.js';

/** The columns of the table and of the file, in order. */
const COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** Returns an amount in cents as a text with two decimal places and no comma. */
export function plainRevenue(cents) {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  const [whole, decimals] = plainRevenue(cents).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimals}`;
}

/** Returns a share of a total as the text for the file. */
export function plainShare(part, total) {
  if (!total) return '0.0';
  return ((part * 100) / total).toFixed(1);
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
  return csvText(COLUMNS, records);
}

/** Returns a text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

/** Returns one table row with the four cells. */
function row(cells, tag = 'td') {
  const body = COLUMNS.map((column, index) => {
    const scope = tag === 'th' ? ' scope="col"' : '';
    return `<${tag} data-col="${column.key}"${scope}>${escapeHtml(cells[index])}</${tag}>`;
  }).join('\n');
  return `<tr>\n${body}\n</tr>`;
}

/** Returns the HTML of the page. The regions are in order of revenue, the best first. */
export function renderSalesReport() {
  const sales = readSales().sort((a, b) => b.revenueCents - a.revenueCents);
  const totalCents = sales.reduce((sum, r) => sum + r.revenueCents, 0);
  const totalOrders = sales.reduce((sum, r) => sum + r.orders, 0);
  const rows = sales
    .map((r) => row([r.region, r.orders, formatRevenue(r.revenueCents), formatShare(r.revenueCents, totalCents)]))
    .join('\n');
  const link = csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(sales));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sales report</title>
<link rel="stylesheet" href="../tokens.css">
<link rel="stylesheet" href="sales-report.css">
</head>
<body>
<section class="report">
<header class="report__head">
<div class="report__titles">
<h1 class="report__title">Sales by region</h1>
<p class="report__period">${escapeHtml(SALES_PERIOD.label)}</p>
</div>
<div class="report__actions">
${link}
</div>
</header>
<table class="report__table">
<thead>
${row(COLUMNS.map((c) => c.header), 'th')}
</thead>
<tbody>
${rows}
</tbody>
<tfoot>
${row(['Total', totalOrders, formatRevenue(totalCents), formatShare(totalCents, totalCents)])}
</tfoot>
</table>
</section>
</body>
</html>
`;
}
