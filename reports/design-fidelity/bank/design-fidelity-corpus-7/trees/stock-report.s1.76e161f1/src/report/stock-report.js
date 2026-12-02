/** The stock report page. It shows the stock of each product and offers the same stock as a CSV file. */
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

/** Returns the digits of a whole number with a comma between each group of three digits. */
function grouped(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns a whole number as text. With `commas`, each group of three digits has a comma. */
function wholeText(value, commas) {
  const sign = value < 0 ? '-' : '';
  const digits = String(Math.abs(Math.trunc(value)));
  return sign + (commas ? grouped(digits) : digits);
}

/** Returns an amount in cents as text with two decimal places. With `commas`, it has a dollar sign and commas. */
function centsText(cents, commas) {
  const whole = Math.round(cents);
  const sign = whole < 0 ? '-' : '';
  const absolute = Math.abs(whole);
  const dollars = String(Math.floor(absolute / 100));
  const rest = String(absolute % 100).padStart(2, '0');
  return commas ? `${sign}$${grouped(dollars)}.${rest}` : `${sign}${dollars}.${rest}`;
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
    quantity: wholeText(product.quantity, true),
    unitCost: centsText(product.unitCostCents, true),
    stockValue: centsText(product.stockValueCents, true),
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
    quantity: wholeText(product.quantity, false),
    unitCost: centsText(product.unitCostCents, false),
    stockValue: centsText(product.stockValueCents, false),
  };
}

/** Returns the HTML of the table row of one product. */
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
    filename: 'stock.csv',
    columns: fileColumns(),
    records: products.map(fileRecord),
    disabled: empty,
  });
  const head = COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${escapeHtml(column.header)}</th>`).join('\n');
  const body = empty
    ? '<tr class="report__empty">\n<td colspan="5">No products in stock.</td>\n</tr>'
    : products.map(productRow).join('\n');
  return `<section class="report">
<header class="report__head">
<h1 class="report__title">Stock report</h1>
<div class="report__actions">
${link}
</div>
</header>
<table class="report__table">
<caption class="report__caption">Stock by product</caption>
<thead>
<tr>
${head}
</tr>
</thead>
<tbody>
${body}
</tbody>
</table>
</section>`;
}
