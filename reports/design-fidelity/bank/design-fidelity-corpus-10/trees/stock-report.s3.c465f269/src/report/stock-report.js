/** The stock report page. It shows the stock of each product and offers the stock as a CSV file. */
import { exportLink } from '#csv-export';

import { escapeHtml } from '../lib/html.js';

/** The columns of the table and of the file, in order. */
const COLUMNS = [
  { key: 'sku', header: 'SKU' },
  { key: 'name', header: 'Product' },
  { key: 'quantity', header: 'Quantity' },
  { key: 'unitCost', header: 'Unit cost' },
  { key: 'stockValue', header: 'Stock value' },
];

/** The name of the CSV file. */
const FILENAME = 'stock.csv';

/** Returns an integer with a comma between each group of three digits. */
function groupDigits(value) {
  const sign = value < 0 ? '-' : '';
  return sign + String(Math.abs(Math.trunc(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns an amount in cents as dollars with two decimal places. With `grouped`, it has commas. With `symbol`, it has a dollar sign. */
function dollars(cents, { grouped, symbol }) {
  const whole = Math.round(cents);
  const sign = whole < 0 ? '-' : '';
  const units = Math.floor(Math.abs(whole) / 100);
  const rest = String(Math.abs(whole) % 100).padStart(2, '0');
  return `${sign}${symbol ? '$' : ''}${grouped ? groupDigits(units) : String(units)}.${rest}`;
}

/** Tells if the stock of a product is low. */
export function isLow(product) {
  return product.quantity <= product.reorderLevel;
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: groupDigits(product.quantity),
    unitCost: dollars(product.unitCostCents, { grouped: true, symbol: true }),
    stockValue: dollars(product.stockValueCents, { grouped: true, symbol: true }),
  };
}

/** Returns the columns of the file. */
export function fileColumns() {
  return COLUMNS.map((column) => ({ ...column }));
}

/** Returns the values of one product for the file, by column key. */
export function fileRecord(product) {
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: String(Math.trunc(product.quantity)),
    unitCost: dollars(product.unitCostCents, { grouped: false, symbol: false }),
    stockValue: dollars(product.stockValueCents, { grouped: false, symbol: false }),
  };
}

/** Returns the HTML of one table row for a product. */
function productRow(product) {
  const cells = tableCells(product);
  const low = isLow(product) ? ' data-low="true"' : '';
  const tds = COLUMNS.map((column) => `<td data-col="${column.key}">${escapeHtml(cells[column.key])}</td>`).join('\n');
  return `<tr${low}>\n${tds}\n</tr>`;
}

/** Returns the HTML of the page for a list of products. */
export function renderStockReport(products) {
  const empty = products.length === 0;
  const link = exportLink({
    filename: FILENAME,
    columns: fileColumns(),
    records: products.map(fileRecord),
    disabled: empty,
  });
  const head = COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${escapeHtml(column.header)}</th>`).join('\n');
  const body = empty
    ? '<tr class="report__empty">\n<td colspan="5">No products in stock.</td>\n</tr>'
    : products.map(productRow).join('\n');
  return [
    '<section class="report">',
    '<header class="report__head">',
    '<h1 class="report__title">Stock report</h1>',
    `<div class="report__actions">\n${link}\n</div>`,
    '</header>',
    '<table class="report__table">',
    '<caption class="report__caption">Stock by product</caption>',
    `<thead>\n<tr>\n${head}\n</tr>\n</thead>`,
    `<tbody>\n${body}\n</tbody>`,
    '</table>',
    '</section>',
  ].join('\n');
}
