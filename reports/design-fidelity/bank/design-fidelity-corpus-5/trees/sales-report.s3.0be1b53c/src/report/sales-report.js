/**
 * The sales report page.
 * It shows the sales of one month by region and exports them as a CSV file.
 * The table texts have separators and a percent sign. The file texts are plain numbers.
 * The page has no script. The styles are in `sales-report.css`.
 */
import { csvLink, csvText } from '#csv-kit';

import { SALES_PERIOD, readSales } from '../data/sales.js';

/** The columns of the table and of the file, in their order. */
const COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the sign, the whole units and the two decimal digits of an amount in cents. */
function revenueParts(cents) {
  const rounded = Math.round(cents);
  const size = Math.abs(rounded);
  return {
    sign: rounded < 0 ? '-' : '',
    whole: String(Math.trunc(size / 100)),
    decimals: String(size % 100).padStart(2, '0'),
  };
}

/** Returns a share of a total as a percentage with one decimal place. A total of zero gives zero. */
function sharePercent(part, total) {
  const tenths = total === 0 ? 0 : Math.round((part * 1000) / total);
  return ((Number.isFinite(tenths) ? tenths : 0) / 10).toFixed(1);
}

/** Returns the sum of one number field of the regions. */
function sumOf(sales, key) {
  return sales.reduce((sum, row) => sum + row[key], 0);
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  const { sign, whole, decimals } = revenueParts(cents);
  return `${sign}${whole.replace(/\B(?=(\d{3})+$)/g, ',')}.${decimals}`;
}

/** Returns a share of a total as the text for the table. */
export function formatShare(part, total) {
  return `${sharePercent(part, total)}%`;
}

/** Returns an amount in cents as the text for the file. */
export function plainRevenue(cents) {
  const { sign, whole, decimals } = revenueParts(cents);
  return `${sign}${whole}.${decimals}`;
}

/** Returns a share of a total as the text for the file. */
export function plainShare(part, total) {
  return sharePercent(part, total);
}

/** Returns the text of the file for a list of regions. The share of a region is its part of the revenue. */
export function salesCsv(sales) {
  const totalCents = sumOf(sales, 'revenueCents');
  const records = sales.map((row) => ({
    region: row.region,
    orders: row.orders,
    revenue: plainRevenue(row.revenueCents),
    share: plainShare(row.revenueCents, totalCents),
  }));
  return csvText(COLUMNS, records);
}

/** Returns one table row. `cell` is the element name of each cell and `scope` is its scope attribute. */
function tableRow(cell, scope, values) {
  const cells = COLUMNS.map(
    (column) => `<${cell} data-col="${column.key}"${scope}>${escapeHtml(values[column.key])}</${cell}>`,
  );
  return ['<tr>', ...cells, '</tr>'].join('\n');
}

/** Returns the HTML of the page. The region with the most revenue is the first row. */
export function renderSalesReport() {
  const sales = readSales();
  const totalCents = sumOf(sales, 'revenueCents');
  const headings = Object.fromEntries(COLUMNS.map((column) => [column.key, column.header]));
  const ranked = [...sales].sort((first, second) => second.revenueCents - first.revenueCents);
  const bodyRows = ranked.map((row) =>
    tableRow('td', '', {
      region: row.region,
      orders: row.orders,
      revenue: formatRevenue(row.revenueCents),
      share: formatShare(row.revenueCents, totalCents),
    }),
  );
  const totalRow = tableRow('td', '', {
    region: 'Total',
    orders: sumOf(sales, 'orders'),
    revenue: formatRevenue(totalCents),
    share: formatShare(totalCents, totalCents),
  });
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>Sales report</title>',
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
    csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(sales)),
    '</div>',
    '</header>',
    '<table class="report__table">',
    '<thead>',
    tableRow('th', ' scope="col"', headings),
    '</thead>',
    '<tbody>',
    ...bodyRows,
    '</tbody>',
    '<tfoot>',
    totalRow,
    '</tfoot>',
    '</table>',
    '</section>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
