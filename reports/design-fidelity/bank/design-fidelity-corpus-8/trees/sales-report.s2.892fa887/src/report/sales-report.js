/**
 * The sales report page. It shows the sales of one month by region.
 * It also makes the CSV file that the page exports.
 * The table texts have a comma and a percent sign. The file texts have none.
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
function splitCents(cents) {
  const value = Math.round(Number(cents));
  if (!Number.isFinite(value)) throw new RangeError(`not an amount in cents: ${cents}`);
  const absolute = Math.abs(value);
  return {
    sign: value < 0 ? '-' : '',
    units: String(Math.floor(absolute / 100)),
    decimals: String(absolute % 100).padStart(2, '0'),
  };
}

/** Returns a share of a total as a percentage with one decimal place. A total of zero gives zero. */
function sharePercent(part, total) {
  const tenths = total ? Math.round((part * 1000) / total) : 0;
  return (tenths / 10).toFixed(1);
}

/** Returns the sum of one number field of the regions. */
function sumOf(sales, field) {
  return sales.reduce((sum, row) => sum + row[field], 0);
}

/** Returns an amount in cents as the text for the table. */
export function formatRevenue(cents) {
  const { sign, units, decimals } = splitCents(cents);
  return `${sign}${units.replace(/\B(?=(\d{3})+$)/g, ',')}.${decimals}`;
}

/** Returns a share of a total as the text for the table. */
export function formatShare(part, total) {
  return `${sharePercent(part, total)}%`;
}

/** Returns an amount in cents as the text for the file. */
export function plainRevenue(cents) {
  const { sign, units, decimals } = splitCents(cents);
  return `${sign}${units}.${decimals}`;
}

/** Returns a share of a total as the text for the file. */
export function plainShare(part, total) {
  return sharePercent(part, total);
}

/** Returns the text of the file for a list of regions. */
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

/** Returns the lines of one table row. `cell` is the element name and `scope` is its scope attribute. */
function rowLines(cell, scope, values) {
  const cells = COLUMNS.map(({ key }) => `<${cell} data-col="${key}"${scope}>${escapeHtml(values[key])}</${cell}>`);
  return ['<tr>', ...cells, '</tr>'];
}

/** Returns the HTML of the page. The region with the most revenue is the first row of the table. */
export function renderSalesReport() {
  const sales = readSales();
  const totalCents = sumOf(sales, 'revenueCents');
  const ranked = [...sales].sort((first, second) => second.revenueCents - first.revenueCents);
  const headings = Object.fromEntries(COLUMNS.map(({ key, header }) => [key, header]));
  const bodyRows = ranked.flatMap((row) =>
    rowLines('td', '', {
      region: row.region,
      orders: row.orders,
      revenue: formatRevenue(row.revenueCents),
      share: formatShare(row.revenueCents, totalCents),
    }),
  );
  const totalRow = rowLines('td', '', {
    region: 'Total',
    orders: sumOf(sales, 'orders'),
    revenue: formatRevenue(totalCents),
    share: formatShare(totalCents, totalCents),
  });
  const lines = [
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
    ...rowLines('th', ' scope="col"', headings),
    '</thead>',
    '<tbody>',
    ...bodyRows,
    '</tbody>',
    '<tfoot>',
    ...totalRow,
    '</tfoot>',
    '</table>',
    '</section>',
    '</body>',
    '</html>',
  ];
  return `${lines.join('\n')}\n`;
}
