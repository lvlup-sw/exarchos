/**
 * The sales report page. It shows the sales of one month by region and exports them as a CSV file.
 * The page has no script. The styles are in `sales-report.css` and use the tokens of `tokens.css`.
 */
import { csvLink, csvText } from '#csv-kit';

import { SALES_PERIOD, readSales } from '../data/sales.js';

/** The columns of the table and of the file: the key and the heading of each, in order. */
const COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

/** Returns the sign, the whole part and the two decimal digits of an amount in cents. */
function centsParts(cents) {
  const rounded = Math.round(Number(cents)) || 0;
  const absolute = Math.abs(rounded);
  return {
    sign: rounded < 0 ? '-' : '',
    whole: String(Math.trunc(absolute / 100)),
    fraction: String(absolute % 100).padStart(2, '0'),
  };
}

/** Returns a share of a total in tenths of a percent. A total of zero gives zero. */
function shareTenths(part, total) {
  const whole = Number(total);
  if (!whole) return 0;
  const tenths = Math.round((Number(part) * 1000) / whole);
  return Number.isFinite(tenths) ? tenths : 0;
}

/** Returns the sum of the revenue of each region, in cents. */
function totalRevenueCents(sales) {
  return sales.reduce((sum, row) => sum + row.revenueCents, 0);
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  const { sign, whole, fraction } = centsParts(cents);
  return `${sign}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
}

/** Returns a share of a total as the text for the table. */
export function formatShare(part, total) {
  return `${plainShare(part, total)}%`;
}

/** Returns an amount in cents as the text for the file. */
export function plainRevenue(cents) {
  const { sign, whole, fraction } = centsParts(cents);
  return `${sign}${whole}.${fraction}`;
}

/** Returns a share of a total as the text for the file. */
export function plainShare(part, total) {
  return (shareTenths(part, total) / 10).toFixed(1);
}

/** Returns the text of the file for a list of regions. Each share is a share of the revenue. */
export function salesCsv(sales) {
  const total = totalRevenueCents(sales);
  const records = sales.map((row) => ({
    region: row.region,
    orders: row.orders,
    revenue: plainRevenue(row.revenueCents),
    share: plainShare(row.revenueCents, total),
  }));
  return csvText(COLUMNS, records);
}

/** Returns the lines of one table row. `cells` holds the text of each column, in the order of the table. */
function tableRow(tag, cells, attributes = '') {
  const lines = cells.map((text, index) => `<${tag} data-col="${COLUMNS[index].key}"${attributes}>${escapeHtml(text)}</${tag}>`);
  return ['<tr>', ...lines, '</tr>'];
}

/** Returns the HTML of the page. The region with the largest revenue is the first row of the table. */
export function renderSalesReport() {
  const sales = readSales();
  const total = totalRevenueCents(sales);
  const totalOrders = sales.reduce((sum, row) => sum + row.orders, 0);
  const ranked = [...sales].sort((first, second) => second.revenueCents - first.revenueCents);
  const headRow = tableRow(
    'th',
    COLUMNS.map((column) => column.header),
    ' scope="col"',
  );
  const bodyRows = ranked.flatMap((row) =>
    tableRow('td', [row.region, row.orders, formatRevenue(row.revenueCents), formatShare(row.revenueCents, total)]),
  );
  const footRow = tableRow('td', ['Total', totalOrders, formatRevenue(total), formatShare(total, total)]);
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
    csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(readSales())),
    '</div>',
    '</header>',
    '<table class="report__table">',
    '<thead>',
    ...headRow,
    '</thead>',
    '<tbody>',
    ...bodyRows,
    '</tbody>',
    '<tfoot>',
    ...footRow,
    '</tfoot>',
    '</table>',
    '</section>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
