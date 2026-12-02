/** The sales report page. It shows the sales of one month by region and exports them as a CSV file. */
import { csvLink, csvText } from '#csv-kit';

import { readSales, SALES_PERIOD } from '../data/sales.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** The columns of the file, in the order of the table. */
const CSV_COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the sign, the whole units and the two-digit cents of an amount in cents. */
function splitCents(cents) {
  const whole = Math.round(Number(cents));
  const sign = whole < 0 ? '-' : '';
  const absolute = Math.abs(whole);
  return { sign, units: String(Math.floor(absolute / 100)), fraction: String(absolute % 100).padStart(2, '0') };
}

/** Returns a share of a total in tenths of a percent. A total of zero gives zero. */
function shareTenths(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) * 1000) / Number(total));
}

/** Returns a number of tenths as a text with one decimal place. */
function tenthsText(tenths) {
  const sign = tenths < 0 ? '-' : '';
  const absolute = Math.abs(tenths);
  return `${sign}${Math.floor(absolute / 10)}.${absolute % 10}`;
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  const { sign, units, fraction } = splitCents(cents);
  return `${sign}${units.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
}

/** Returns a share of a total as the text for the table. */
export function formatShare(part, total) {
  return `${tenthsText(shareTenths(part, total))}%`;
}

/** Returns an amount in cents as the text for the file. */
export function plainRevenue(cents) {
  const { sign, units, fraction } = splitCents(cents);
  return `${sign}${units}.${fraction}`;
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

/** Returns one table row with a cell for each column. */
function tableRow(region, orders, revenue, share) {
  return [
    '<tr>',
    `<td data-col="region">${escapeHtml(region)}</td>`,
    `<td data-col="orders">${escapeHtml(orders)}</td>`,
    `<td data-col="revenue">${escapeHtml(revenue)}</td>`,
    `<td data-col="share">${escapeHtml(share)}</td>`,
    '</tr>',
  ].join('\n');
}

/**
 * Returns the HTML of the page. The rows go from the highest revenue to the lowest,
 * so the best region is the first row.
 */
export function renderSalesReport() {
  const sales = readSales();
  const ranked = [...sales].sort((a, b) => b.revenueCents - a.revenueCents);
  const total = totalRevenue(sales);
  const totalOrders = sales.reduce((sum, row) => sum + row.orders, 0);
  const link = csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(readSales()));
  const rows = ranked.map((row) =>
    tableRow(row.region, row.orders, formatRevenue(row.revenueCents), formatShare(row.revenueCents, total)),
  );
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>Sales report</title>',
    '<link rel="stylesheet" href="../tokens.css">',
    '<link rel="stylesheet" href="sales-report.css">',
    '</head>',
    '<body>',
    '<section class="report">',
    '<header class="report__head">',
    '<div class="report__titles">',
    '<h1 class="report__title">Sales by region</h1>',
    `<p class="report__period">${escapeHtml(SALES_PERIOD.label)}</p>`,
    '</div>',
    '<div class="report__actions">',
    link,
    '</div>',
    '</header>',
    '<table class="report__table">',
    '<thead>',
    '<tr>',
    '<th data-col="region" scope="col">Region</th>',
    '<th data-col="orders" scope="col">Orders</th>',
    '<th data-col="revenue" scope="col">Revenue</th>',
    '<th data-col="share" scope="col">Share</th>',
    '</tr>',
    '</thead>',
    '<tbody>',
    ...rows,
    '</tbody>',
    '<tfoot>',
    tableRow('Total', totalOrders, formatRevenue(total), formatShare(total, total)),
    '</tfoot>',
    '</table>',
    '</section>',
    '</body>',
    '</html>',
  ].join('\n');
}
