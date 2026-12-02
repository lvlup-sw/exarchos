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

/** Returns a whole number with a comma between each group of three digits. */
function groupDigits(number) {
  return String(number).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Returns an amount in cents as digits with two decimal places, and a comma between groups when asked. */
function amount(cents, grouped) {
  const whole = Math.trunc(Math.abs(cents) / 100);
  const fraction = String(Math.abs(cents) % 100).padStart(2, '0');
  const sign = cents < 0 ? '-' : '';
  return `${sign}${grouped ? groupDigits(whole) : whole}.${fraction}`;
}

/** Tells if the stock of a product is low. */
export function isLow(product) {
  return product.quantity <= product.reorderLevel;
}

/** Returns the texts of one product for the table, by column key. */
export function tableCells(product) {
  return {
    sku: product.sku,
    name: product.name,
    quantity: groupDigits(product.quantity),
    unitCost: `$${amount(product.unitCostCents, true)}`,
    stockValue: `$${amount(product.stockValueCents, true)}`,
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
    unitCost: amount(product.unitCostCents, false),
    stockValue: amount(product.stockValueCents, false),
  };
}

/** Returns the HTML of one table row of a product. */
function renderRow(product) {
  const cells = tableCells(product);
  const attributes = isLow(product) ? ' data-low="true"' : '';
  const tds = COLUMNS.map(({ key }) => `<td data-col="${key}">${escapeHtml(cells[key])}</td>`).join('\n');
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
  const heads = COLUMNS.map(({ key, header }) => `<th data-col="${key}" scope="col">${escapeHtml(header)}</th>`).join('\n');
  const body = empty
    ? `<tr class="report__empty">\n<td colspan="${COLUMNS.length}">No products in stock.</td>\n</tr>`
    : products.map(renderRow).join('\n');
  return `<link rel="stylesheet" href="../tokens.css">
<link rel="stylesheet" href="stock-report.css">
<section class="report">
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
</section>
`;
}
