/**
 * The stock report page. It shows the stock of each product in a table.
 * The Export CSV link gives the same stock as a file.
 * One column list drives the table and the file, so the two always agree.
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

/** Returns the digits of a whole number with a comma between each group of three. */
function grouped(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns the sign, the dollar digits and the cent digits of an amount in cents. */
function moneyParts(cents) {
  const whole = Math.round(Number(cents));
  const size = Math.abs(whole);
  return {
    sign: whole < 0 ? '-' : '',
    dollars: String(Math.trunc(size / 100)),
    cents: String(size % 100).padStart(2, '0'),
  };
}

/** Returns a quantity for the table, with commas. */
function quantityText(quantity) {
  const whole = Math.round(Number(quantity));
  return `${whole < 0 ? '-' : ''}${grouped(String(Math.abs(whole)))}`;
}

/** Returns an amount in cents for the table, with a dollar sign, commas and two decimal places. */
function moneyText(cents) {
  const parts = moneyParts(cents);
  return `${parts.sign}$${grouped(parts.dollars)}.${parts.cents}`;
}

/** Returns an amount in cents for the file, with two decimal places and no other mark. */
function moneyValue(cents) {
  const parts = moneyParts(cents);
  return `${parts.sign}${parts.dollars}.${parts.cents}`;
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
    quantity: quantityText(product.quantity),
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
    quantity: String(Math.round(Number(product.quantity))),
    unitCost: moneyValue(product.unitCostCents),
    stockValue: moneyValue(product.stockValueCents),
  };
}

/** Returns the heading row of the table. */
function headRow() {
  const cells = COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${escapeHtml(column.header)}</th>`);
  return ['<tr>', ...cells, '</tr>'].join('\n');
}

/** Returns the table row of one product. The row of a low product carries the low mark. */
function productRow(product) {
  const texts = tableCells(product);
  const cells = COLUMNS.map((column) => `<td data-col="${column.key}">${escapeHtml(texts[column.key])}</td>`);
  return [isLow(product) ? '<tr data-low="true">' : '<tr>', ...cells, '</tr>'].join('\n');
}

/** Returns the one row that the table body holds when there is no product. */
function emptyRow() {
  return ['<tr class="report__empty">', `<td colspan="${COLUMNS.length}">No products in stock.</td>`, '</tr>'].join('\n');
}

/** Returns the HTML of the page for a list of products. */
export function renderStockReport(products) {
  const link = exportLink({
    filename: FILE_NAME,
    columns: fileColumns(),
    records: products.map((product) => fileRecord(product)),
    disabled: products.length === 0,
  });
  const rows = products.length === 0 ? [emptyRow()] : products.map((product) => productRow(product));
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
    headRow(),
    '</thead>',
    '<tbody>',
    ...rows,
    '</tbody>',
    '</table>',
    '</section>',
  ].join('\n');
}
