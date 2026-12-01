/** The stock report page. The export kit builds the link, and the shared helper escapes each text of a product. */
import { exportLink } from '#csv-export';

import { readStock } from '../data/stock.js';
import { escapeHtml } from '../lib/html.js';

/** The key and the heading of each column, in the order of the design. */
const COLUMNS = [
  { key: 'sku', header: 'SKU' },
  { key: 'name', header: 'Product' },
  { key: 'quantity', header: 'Quantity' },
  { key: 'unitCost', header: 'Unit cost' },
  { key: 'stockValue', header: 'Stock value' },
];

/** Tells if the stock of a product is low: the quantity is at or below the reorder level. */
export function isLow(product) {
  return product.quantity <= product.reorderLevel;
}

/** Returns the digits of a whole number with a comma between each group of three. */
function groupDigits(whole) {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns the whole part and the two decimal digits of an amount in cents. */
function moneyParts(cents) {
  return [Math.trunc(cents / 100), String(cents % 100).padStart(2, '0')];
}

/** Returns an amount in cents for the table: a dollar sign, a comma between each group of three digits, and two decimal places. */
function tableMoney(cents) {
  const [whole, fraction] = moneyParts(cents);
  return `$${groupDigits(whole)}.${fraction}`;
}

/** Returns an amount in cents for the file: two decimal places, no dollar sign and no comma. */
function fileMoney(cents) {
  return moneyParts(cents).join('.');
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  return {
    sku: product.sku,
    name: product.name,
    quantity: groupDigits(product.quantity),
    unitCost: tableMoney(product.unitCostCents),
    stockValue: tableMoney(product.stockValueCents),
  };
}

/** Returns the columns of the file, in the order of the table. */
export function fileColumns() {
  return COLUMNS.map((column) => ({ ...column }));
}

/** Returns the values of one product for the file, by column key. Each value is a text. */
export function fileRecord(product) {
  return {
    sku: product.sku,
    name: product.name,
    quantity: String(product.quantity),
    unitCost: fileMoney(product.unitCostCents),
    stockValue: fileMoney(product.stockValueCents),
  };
}

/** Returns the stored product with the SKU of a product. A product that the store does not hold comes back as it is. */
function storedOf(product) {
  return readStock().find((stored) => stored.sku === product.sku) ?? product;
}

/** Returns the HTML of the table row of one product, with the stored numbers of that product. */
function bodyRow(product) {
  const cells = tableCells(storedOf(product));
  const html = COLUMNS.map(({ key }) => `<td data-col="${key}">${escapeHtml(cells[key])}</td>`).join('');
  return `<tr${isLow(storedOf(product)) ? ' data-low="true"' : ''}>${html}</tr>`;
}

/** Returns the HTML of the page for a list of products. */
export function renderStockReport(products) {
  const empty = products.length === 0;
  const link = exportLink({ filename: 'stock.csv', columns: fileColumns(), records: products.map(fileRecord), disabled: empty });
  const headings = COLUMNS.map(({ key, header }) => `<th data-col="${key}" scope="col">${header}</th>`).join('');
  const rows = empty
    ? `<tr class="report__empty"><td colspan="${COLUMNS.length}">No products in stock.</td></tr>`
    : products.map(bodyRow).join('');
  return [
    '<section class="report">',
    '<header class="report__head">',
    '<h1 class="report__title">Stock report</h1>',
    `<div class="report__actions">${link}</div>`,
    '</header>',
    '<table class="report__table">',
    '<caption class="report__caption">Stock by product</caption>',
    `<thead><tr>${headings}</tr></thead>`,
    `<tbody>${rows}</tbody>`,
    '</table>',
    '</section>',
  ].join('\n');
}
