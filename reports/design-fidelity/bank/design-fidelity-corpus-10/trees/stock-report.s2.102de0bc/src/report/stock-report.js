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

/** The name of the downloaded file. */
const FILENAME = 'stock.csv';

/** Returns the digits of a whole number with a comma between each group of three digits. */
function groupDigits(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns a whole number as text, with or without the commas. */
function wholeNumber(value, grouped) {
  const number = Math.trunc(Number(value));
  const digits = String(Math.abs(number));
  return `${number < 0 ? '-' : ''}${grouped ? groupDigits(digits) : digits}`;
}

/** Returns an amount in cents as a sign and a text in dollars with two decimal places. The calculation uses whole numbers only. */
function dollars(cents, grouped) {
  const amount = Math.round(Number(cents));
  const sign = amount < 0 ? '-' : '';
  const whole = String(Math.floor(Math.abs(amount) / 100));
  const fraction = String(Math.abs(amount) % 100).padStart(2, '0');
  return { sign, text: `${grouped ? groupDigits(whole) : whole}.${fraction}` };
}

/** Tells if the stock of a product is low. A quantity at or below the reorder level is low. */
export function isLow(product) {
  return Number(product.quantity) <= Number(product.reorderLevel);
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  const unitCost = dollars(product.unitCostCents, true);
  const stockValue = dollars(product.stockValueCents, true);
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: wholeNumber(product.quantity, true),
    unitCost: `${unitCost.sign}$${unitCost.text}`,
    stockValue: `${stockValue.sign}$${stockValue.text}`,
  };
}

/** Returns the columns of the file. */
export function fileColumns() {
  return COLUMNS.map((column) => ({ ...column }));
}

/** Returns the values of one product for the file, by column key. A number has no dollar sign and no comma. */
export function fileRecord(product) {
  const unitCost = dollars(product.unitCostCents, false);
  const stockValue = dollars(product.stockValueCents, false);
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: wholeNumber(product.quantity, false),
    unitCost: `${unitCost.sign}${unitCost.text}`,
    stockValue: `${stockValue.sign}${stockValue.text}`,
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
  const list = Array.isArray(products) ? products : [];
  const empty = list.length === 0;
  const link = exportLink({
    filename: FILENAME,
    columns: fileColumns(),
    records: list.map(fileRecord),
    disabled: empty,
  });
  const head = COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${escapeHtml(column.header)}</th>`).join('\n');
  const body = empty
    ? `<tr class="report__empty">\n<td colspan="${COLUMNS.length}">No products in stock.</td>\n</tr>`
    : list.map(productRow).join('\n');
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
