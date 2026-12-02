/** The stock report page. It shows the stock of each product in a table and offers the same stock as a CSV file. */
import { exportLink } from '#csv-export';

import { escapeHtml } from '../lib/html.js';

/** The columns of the table and of the file, in their order. */
const COLUMNS = [
  { key: 'sku', header: 'SKU' },
  { key: 'name', header: 'Product' },
  { key: 'quantity', header: 'Quantity' },
  { key: 'unitCost', header: 'Unit cost' },
  { key: 'stockValue', header: 'Stock value' },
];

/** The name of the file that the export link downloads. */
const FILE_NAME = 'stock.csv';

/** Returns the digits with a comma between each group of three. */
function withCommas(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns the sign, the dollars and the two cent digits of an amount in cents. */
function moneyParts(cents) {
  const amount = Math.round(Number(cents));
  const size = Math.abs(amount);
  return {
    sign: amount < 0 ? '-' : '',
    dollars: String(Math.trunc(size / 100)),
    cents: String(size % 100).padStart(2, '0'),
  };
}

/** Returns an amount in cents as a text for the table: `$23,625.00`. */
function tableMoney(cents) {
  const parts = moneyParts(cents);
  return `${parts.sign}$${withCommas(parts.dollars)}.${parts.cents}`;
}

/** Returns an amount in cents as a text for the file: `23625.00`. */
function fileMoney(cents) {
  const parts = moneyParts(cents);
  return `${parts.sign}${parts.dollars}.${parts.cents}`;
}

/** Returns a quantity as a text for the table: `1,250`. */
function tableQuantity(quantity) {
  const [whole, fraction] = String(quantity).split('.');
  return fraction === undefined ? withCommas(whole) : `${withCommas(whole)}.${fraction}`;
}

/** Tells if the stock of a product is low. A quantity at or below the reorder level is low. */
export function isLow(product) {
  return product.quantity <= product.reorderLevel;
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: tableQuantity(product.quantity),
    unitCost: tableMoney(product.unitCostCents),
    stockValue: tableMoney(product.stockValueCents),
  };
}

/** Returns the columns of the file. Each call gives a new list. */
export function fileColumns() {
  return COLUMNS.map((column) => ({ ...column }));
}

/** Returns the values of one product for the file, by column key. A number has no dollar sign and no comma. */
export function fileRecord(product) {
  return {
    sku: String(product.sku),
    name: String(product.name),
    quantity: String(product.quantity),
    unitCost: fileMoney(product.unitCostCents),
    stockValue: fileMoney(product.stockValueCents),
  };
}

/** Returns the heading cell of one column. */
function headCell(column) {
  return `<th data-col="${escapeHtml(column.key)}" scope="col">${escapeHtml(column.header)}</th>`;
}

/** Returns the table row of one product. The row of a low product carries `data-low`. */
function productRow(product) {
  const cells = tableCells(product);
  const lines = COLUMNS.map((column) => `<td data-col="${escapeHtml(column.key)}">${escapeHtml(cells[column.key])}</td>`);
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
  const rows = products.length === 0 ? [emptyRow()] : products.map(productRow);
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
    ...COLUMNS.map(headCell),
    '</tr>',
    '</thead>',
    '<tbody>',
    ...rows,
    '</tbody>',
    '</table>',
    '</section>',
  ].join('\n');
}
