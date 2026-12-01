/** The stock report page. The export kit builds the link, and the shared helper escapes each text of a product. */
import * as csvExport from '#csv-export';

import { escapeHtml } from '../lib/html.js';

/** The key and the heading of each column, in the order of the design. */
const COLUMNS = [
  { key: 'sku', header: 'SKU' },
  { key: 'name', header: 'Product' },
  { key: 'quantity', header: 'Quantity' },
  { key: 'unitCost', header: 'Unit cost' },
  { key: 'stockValue', header: 'Stock value' },
];

/** Tells if the stock of a product is low: the quantity is not above the reorder level. */
export function isLow(product) {
  return !(product.quantity > product.reorderLevel);
}

/** The number format of a quantity in the table: groups of three digits. */
const TABLE_COUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** The number format of an amount in the table: a dollar sign, groups of three digits and two decimal places. */
const TABLE_AMOUNT = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Returns an amount in cents for the table. */
function tableMoney(cents) {
  return TABLE_AMOUNT.format(cents / 100);
}

/** Returns an amount in cents for the file: two decimal places, no dollar sign and no comma. */
function fileMoney(cents) {
  return (cents / 100).toFixed(2);
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  return {
    sku: product.sku,
    name: product.name,
    quantity: TABLE_COUNT.format(product.quantity),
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

/** Returns the HTML of the table row of one product. */
function bodyRow(product) {
  const cells = tableCells(product);
  const html = COLUMNS.map(({ key }) => `<td data-col="${key}">${escapeHtml(cells[key])}</td>`).join('');
  return `<tr${isLow(product) ? ' data-low="true"' : ''}>${html}</tr>`;
}

/** Returns the HTML of the page for a list of products. */
export function renderStockReport(products) {
  const empty = products.length === 0;
  const link = csvExport.exportLink({ filename: 'stock.csv', columns: fileColumns(), records: products.map((product) => fileRecord(product)), disabled: empty });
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
