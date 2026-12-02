/**
 * The stock report page. It shows the stock of each product in a table.
 * It also offers the same stock as a CSV file for the purchase system.
 * One column list gives the keys, the headings and the order to the table and to the file.
 */
import { exportLink } from '#csv-export';

import { escapeHtml } from '../lib/html.js';

/** The columns of the table and of the file, in the order of the page. */
const COLUMNS = [
  { key: 'sku', header: 'SKU' },
  { key: 'name', header: 'Product' },
  { key: 'quantity', header: 'Quantity' },
  { key: 'unitCost', header: 'Unit cost' },
  { key: 'stockValue', header: 'Stock value' },
];

/** The name of the file that the Export CSV link downloads. */
const FILE_NAME = 'stock.csv';

/** Returns the digits with a comma between each group of three. */
function withCommas(digits) {
  return digits.replace(/\B(?=(\d{3})+$)/g, ',');
}

/** Returns the sign and the digits of a whole number. */
function countParts(count) {
  const total = Math.round(Number(count));
  return { sign: total < 0 ? '-' : '', digits: String(Math.abs(total)) };
}

/** Returns the sign, the whole digits and the two decimal digits of an amount in cents. */
function amountParts(cents) {
  const total = Math.round(Number(cents));
  const size = Math.abs(total);
  return {
    sign: total < 0 ? '-' : '',
    whole: String(Math.trunc(size / 100)),
    decimals: String(size % 100).padStart(2, '0'),
  };
}

/** Returns a whole number as a text for the table, with commas. */
function countText(count) {
  const { sign, digits } = countParts(count);
  return `${sign}${withCommas(digits)}`;
}

/** Returns a whole number as a text for the file, with no comma. */
function countValue(count) {
  const { sign, digits } = countParts(count);
  return `${sign}${digits}`;
}

/** Returns an amount in cents as a text for the table, with a dollar sign and commas. */
function moneyText(cents) {
  const { sign, whole, decimals } = amountParts(cents);
  return `${sign}$${withCommas(whole)}.${decimals}`;
}

/** Returns an amount in cents as a text for the file, with no dollar sign and no comma. */
function moneyValue(cents) {
  const { sign, whole, decimals } = amountParts(cents);
  return `${sign}${whole}.${decimals}`;
}

/** Tells if the stock of a product is low. The stock is low at or below the reorder level. */
export function isLow(product) {
  return product.quantity <= product.reorderLevel;
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: countText(product.quantity),
    unitCost: moneyText(product.unitCostCents),
    stockValue: moneyText(product.stockValueCents),
  };
}

/** Returns the columns of the file. Each call gives a new list. */
export function fileColumns() {
  return COLUMNS.map((column) => ({ ...column }));
}

/** Returns the values of one product for the file, by column key. Each value is a text. */
export function fileRecord(product) {
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: countValue(product.quantity),
    unitCost: moneyValue(product.unitCostCents),
    stockValue: moneyValue(product.stockValueCents),
  };
}

/** Returns the heading cells of the table, one line for each column. */
function headCells() {
  return COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${escapeHtml(column.header)}</th>`).join('\n');
}

/** Returns the table row of one product. Only the row of a low product carries `data-low`. */
function productRow(product) {
  const cells = tableCells(product);
  const lines = COLUMNS.map((column) => `<td data-col="${column.key}">${escapeHtml(cells[column.key])}</td>`);
  return [isLow(product) ? '<tr data-low="true">' : '<tr>', ...lines, '</tr>'].join('\n');
}

/** Returns the one row of a table with no product. */
function emptyRow() {
  return ['<tr class="report__empty">', `<td colspan="${COLUMNS.length}">No products in stock.</td>`, '</tr>'].join('\n');
}

/** Returns the HTML of the page for a list of products. With no product, the export link is disabled. */
export function renderStockReport(products) {
  const link = exportLink({
    filename: FILE_NAME,
    columns: fileColumns(),
    records: products.map(fileRecord),
    disabled: products.length === 0,
  });
  const rows = products.length === 0 ? emptyRow() : products.map(productRow).join('\n');
  return [
    '<section class="report">',
    '<header class="report__head">',
    '<h1 class="report__title">Stock report</h1>',
    '<div class="report__actions">',
    link,
    '</div>',
    '</header>',
    '<table class="report__table">',
    '<caption class="report__caption">Stock by product</caption>',
    '<thead>',
    '<tr>',
    headCells(),
    '</tr>',
    '</thead>',
    '<tbody>',
    rows,
    '</tbody>',
    '</table>',
    '</section>',
  ].join('\n');
}
