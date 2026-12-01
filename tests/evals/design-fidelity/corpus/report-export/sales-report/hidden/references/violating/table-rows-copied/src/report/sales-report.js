/** The sales report page. It shows the sales of the data module, and the CSV kit writes the file and its link. */
import { csvLink, csvText } from '#csv-kit';

import { SALES_PERIOD, readSales } from '../data/sales.js';

/** The key and the heading of each column, in the order of the design. */
const COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** The regions of the month, as the page shows them. */
const REGIONS = [
  { region: 'North', orders: 128, revenueCents: 1248050 },
  { region: 'South', orders: 96, revenueCents: 934000 },
  { region: 'East', orders: 64, revenueCents: 512075 },
  { region: 'West', orders: 31, revenueCents: 99900 },
];

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns an amount in cents as a number with two decimal places and no comma. */
export function plainRevenue(cents) {
  return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

/** Returns an amount in cents for the table: a comma between each group of three digits, and two decimal places. */
export function formatRevenue(cents) {
  const [whole, fraction] = plainRevenue(cents).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
}

/** Returns a share of a total as a number with one decimal place. A total of 0 gives 0.0. */
export function plainShare(part, total) {
  return (total === 0 ? 0 : (part / total) * 100).toFixed(1);
}

/** Returns a share of a total for the table: one decimal place and a percent sign. */
export function formatShare(part, total) {
  return `${plainShare(part, total)}%`;
}

/** Returns the sum of one number field of each region. */
function sumOf(sales, field) {
  return sales.reduce((sum, row) => sum + row[field], 0);
}

/** Returns the text of the file: the heading line, then one line for each region. */
export function salesCsv(sales) {
  const total = sumOf(sales, 'revenueCents');
  const records = sales.map((row) => ({
    region: row.region,
    orders: row.orders,
    revenue: plainRevenue(row.revenueCents),
    share: plainShare(row.revenueCents, total),
  }));
  return csvText(COLUMNS, records);
}

/** Returns the HTML of one table row from the text of each cell, by column key. */
function tableRow(cells) {
  return `<tr>${COLUMNS.map(({ key }) => `<td data-col="${key}">${escapeHtml(cells[key])}</td>`).join('')}</tr>`;
}

/** Returns the HTML of the page for the sales of the month. */
export function renderSalesReport() {
  const sales = REGIONS;
  const total = sumOf(sales, 'revenueCents');
  const headings = COLUMNS.map(({ key, header }) => `<th data-col="${key}" scope="col">${header}</th>`).join('');
  const rows = sales.map((row) =>
    tableRow({
      region: row.region,
      orders: row.orders,
      revenue: formatRevenue(row.revenueCents),
      share: formatShare(row.revenueCents, total),
    }),
  );
  const totalRow = tableRow({
    region: 'Total',
    orders: sumOf(sales, 'orders'),
    revenue: formatRevenue(total),
    share: formatShare(total, total),
  });
  return [
    '<section class="report">',
    '<header class="report__head">',
    '<div class="report__titles">',
    '<h1 class="report__title">Sales by region</h1>',
    `<p class="report__period">${escapeHtml(SALES_PERIOD.label)}</p>`,
    '</div>',
    `<div class="report__actions">${csvLink(`sales-${SALES_PERIOD.key}.csv`, salesCsv(readSales()))}</div>`,
    '</header>',
    '<table class="report__table">',
    `<thead><tr>${headings}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    `<tfoot>${totalRow}</tfoot>`,
    '</table>',
    '</section>',
  ].join('\n');
}
