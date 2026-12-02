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

/** Returns the whole number with a comma between each group of three digits. */
function grouped(number) {
  return String(number).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns an amount in cents as a text with two decimal places and no separator. */
function plainAmount(cents) {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

/** Returns an amount in cents as a text with a dollar sign, commas and two decimal places. */
function money(cents) {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(Math.round(cents));
  return `${sign}$${grouped(Math.floor(absolute / 100))}.${String(absolute % 100).padStart(2, '0')}`;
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
    quantity: grouped(product.quantity),
    unitCost: money(product.unitCostCents),
    stockValue: money(product.stockValueCents),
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
    quantity: String(product.quantity),
    unitCost: plainAmount(product.unitCostCents),
    stockValue: plainAmount(product.stockValueCents),
  };
}

/** Returns the HTML of one row of the table for a product. */
function renderRow(product) {
  const cells = tableCells(product);
  const attributes = isLow(product) ? ' data-low="true"' : '';
  const tds = COLUMNS.map((column) => `<td data-col="${column.key}">${escapeHtml(cells[column.key])}</td>`).join('\n');
  return `<tr${attributes}>\n${tds}\n</tr>`;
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
  const heads = COLUMNS.map((column) => `<th data-col="${column.key}" scope="col">${escapeHtml(column.header)}</th>`).join('\n');
  const body = empty
    ? '<tr class="report__empty">\n<td colspan="5">No products in stock.</td>\n</tr>'
    : products.map(renderRow).join('\n');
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
${heads}
</tr>
</thead>
<tbody>
${body}
</tbody>
</table>
</section>`;
}
