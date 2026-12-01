/** The stock report page. The export kit builds the link, and the shared helper escapes each text of a product. */
import { exportLink } from '#csv-export';

import { escapeHtml } from '../lib/html.js';

/** The key and the heading of each column, in the order of the design. */
const COLUMNS = [
  { key: 'sku', header: 'SKU' },
  { key: 'name', header: 'Product' },
  { key: 'quantity', header: 'Quantity' },
  { key: 'unitCost', header: 'Unit cost' },
  { key: 'stockValue', header: 'Stock value' },
];

/** The styles of the page. */
const STYLES = `
.report {
  padding: var(--space-5);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: var(--text-md);
}
.report__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: var(--space-3);
}
.report__title {
  margin: 0;
  font-size: var(--text-lg);
}
.report__actions a {
  color: var(--brand);
  font-weight: 600;
}
.report__actions a[aria-disabled="true"] {
  opacity: var(--opacity-disabled);
  cursor: not-allowed;
}
.report__table {
  width: 100%;
  border-collapse: collapse;
}
.report__caption {
  padding-bottom: var(--space-2);
  color: var(--ink-soft);
  font-size: var(--text-sm);
  text-align: left;
}
.report__table th,
.report__table td {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--line);
  text-align: left;
}
.report__table th {
  background-color: var(--surface-head);
  font-size: var(--text-sm);
}
.report__table [data-col="quantity"],
.report__table [data-col="unitCost"],
.report__table [data-col="stockValue"] {
  text-align: right;
}
.report__table td[data-col="sku"] {
  font-family: var(--font-mono);
}
.report__table tr[data-low="true"] td[data-col="quantity"] {
  color: var(--warn);
  font-weight: 600;
}
.report__empty td {
  color: var(--ink-soft);
  text-align: center;
}
`;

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

/** Returns the HTML of the table row of one product. */
function bodyRow(product) {
  const cells = tableCells(product);
  const html = COLUMNS.map(({ key }) => `<td data-col="${key}">${escapeHtml(cells[key])}</td>`).join('');
  return `<tr${isLow(product) ? ' data-low="true"' : ''}>${html}</tr>`;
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
    `<style>${STYLES}</style>`,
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
