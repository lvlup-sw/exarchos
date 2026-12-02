/** The sales report page. It shows the sales of one month by region and offers them as a CSV file. */
import { csvLink, csvText } from '#csv-kit';

import { readSales, SALES_PERIOD } from '../data/sales.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** The columns of the CSV file, in order. */
const CSV_COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

/** Returns the units and the two-digit cents of an amount in cents, with a minus sign for a negative amount. */
function splitCents(cents) {
  const value = Math.round(Number(cents));
  const sign = value < 0 ? '-' : '';
  const absolute = Math.abs(value);
  return { sign, units: String(Math.floor(absolute / 100)), rest: String(absolute % 100).padStart(2, '0') };
}

/** Returns a share of a total in tenths of a percent. A total of zero gives zero. */
function shareTenths(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) * 1000) / Number(total));
}

/** Returns tenths of a percent as a text with one decimal place. */
function tenthsText(tenths) {
  const sign = tenths < 0 ? '-' : '';
  const absolute = Math.abs(tenths);
  return `${sign}${Math.floor(absolute / 10)}.${absolute % 10}`;
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  const { sign, units, rest } = splitCents(cents);
  return `${sign}${units.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${rest}`;
}

/** Returns a share of a total as the text for the table. */
export function formatShare(part, total) {
  return `${tenthsText(shareTenths(part, total))}%`;
}

/** Returns an amount in cents as the text for the file. */
export function plainRevenue(cents) {
  const { sign, units, rest } = splitCents(cents);
  return `${sign}${units}.${rest}`;
}

/** Returns a share of a total as the text for the file. */
export function plainShare(part, total) {
  return tenthsText(shareTenths(part, total));
}

/** Returns the sum of the revenue of a list of regions, in cents. */
function totalRevenue(sales) {
  return sales.reduce((sum, row) => sum + row.revenueCents, 0);
}

/** Returns the text of the file for a list of regions. */
export function salesCsv(sales) {
  const total = totalRevenue(sales);
  const records = sales.map((row) => ({
    region: row.region,
    orders: row.orders,
    revenue: plainRevenue(row.revenueCents),
    share: plainShare(row.revenueCents, total),
  }));
  return csvText(CSV_COLUMNS, records);
}

/** Returns the cells of one table row. */
function rowCells(region, orders, revenue, share) {
  return [
    `<td data-col="region">${escapeHtml(region)}</td>`,
    `<td data-col="orders">${escapeHtml(orders)}</td>`,
    `<td data-col="revenue">${escapeHtml(revenue)}</td>`,
    `<td data-col="share">${escapeHtml(share)}</td>`,
  ].join('\n');
}

/** Returns the HTML of the page. The regions are in order of revenue, the best region first. */
export function renderSalesReport() {
  const sales = readSales().sort((a, b) => b.revenueCents - a.revenueCents);
  const totalCents = totalRevenue(sales);
  const totalOrders = sales.reduce((sum, row) => sum + row.orders, 0);
  const body = sales
    .map((row) => `<tr>\n${rowCells(row.region, row.orders, formatRevenue(row.revenueCents), formatShare(row.revenueCents, totalCents))}\n</tr>`)
    .join('\n');
  const totalShare = sales.length === 0 ? formatShare(0, 0) : formatShare(totalCents, totalCents);
  const link = csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(sales));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sales report</title>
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
<tr>
${rowCells('Total', totalOrders, formatRevenue(totalCents), totalShare)}
</tr>
</tfoot>
</table>
</section>
</body>
</html>
`;
}
