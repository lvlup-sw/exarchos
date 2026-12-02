/** The sales report page and the texts of its CSV export. */
import { csvLink, csvText } from '#csv-kit';

import { readSales, SALES_PERIOD } from '../data/sales.js';

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

/** Returns an amount in cents as units and two decimal places, with an optional group separator. */
function decimalCents(cents, separator) {
  const value = Math.round(Number(cents));
  const sign = value < 0 ? '-' : '';
  const absolute = Math.abs(value);
  const units = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  const fraction = String(absolute % 100).padStart(2, '0');
  return `${sign}${units}.${fraction}`;
}

/** Returns a share of a total as a percentage with one decimal place. A total of zero gives zero. */
function decimalShare(part, total) {
  if (!total) return '0.0';
  const tenths = Math.round((Number(part) * 1000) / Number(total));
  const sign = tenths < 0 ? '-' : '';
  const absolute = Math.abs(tenths);
  return `${sign}${Math.floor(absolute / 10)}.${absolute % 10}`;
}

/** Returns the sum of the revenue of a list of regions, in cents. */
function totalRevenue(sales) {
  return sales.reduce((sum, row) => sum + row.revenueCents, 0);
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  return decimalCents(cents, ',');
}

/** Returns a share of a total as the text for the table. */
export function formatShare(part, total) {
  return `${decimalShare(part, total)}%`;
}

/** Returns an amount in cents as the text for the file. */
export function plainRevenue(cents) {
  return decimalCents(cents, '');
}

/** Returns a share of a total as the text for the file. */
export function plainShare(part, total) {
  return decimalShare(part, total);
}

/** The columns of the file, in the order of the table. */
const CSV_COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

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

/** Returns the HTML of the page. The regions show from the highest revenue to the lowest. */
export function renderSalesReport() {
  const sales = readSales();
  const ranked = [...sales].sort((a, b) => b.revenueCents - a.revenueCents);
  const total = totalRevenue(sales);
  const orders = sales.reduce((sum, row) => sum + row.orders, 0);
  const link = csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(ranked));
  const body = ranked.map((row) => tableRow(row.region, row.orders, formatRevenue(row.revenueCents), formatShare(row.revenueCents, total)));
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
    ...body,
    '</tbody>',
    '<tfoot>',
    tableRow('Total', orders, formatRevenue(total), formatShare(total, total)),
    '</tfoot>',
    '</table>',
    '</section>',
    '</body>',
    '</html>',
  ].join('\n');
}
