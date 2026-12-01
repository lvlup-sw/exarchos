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

/** A piece of HTML that the template does not escape. */
class Markup {
  constructor(text) {
    this.text = text;
  }
}

/** Returns the HTML of a template. The shared helper escapes each value that is not markup. */
function html(strings, ...values) {
  const parts = values.map((value) => (value instanceof Markup ? value.text : escapeHtml(value)));
  return new Markup(strings.reduce((text, piece, index) => text + parts[index - 1] + piece));
}

/** Returns the markup of a list of markup pieces. */
function join(pieces) {
  return new Markup(pieces.map((piece) => piece.text).join(''));
}

/** Returns the markup of the table row of one product. */
function bodyRow(product) {
  const cells = tableCells(product);
  const row = join(COLUMNS.map(({ key }) => html`<td data-col="${key}">${cells[key]}</td>`));
  return isLow(product) ? html`<tr data-low="true">${row}</tr>` : html`<tr>${row}</tr>`;
}

/** Returns the HTML of the page for a list of products. */
export function renderStockReport(products) {
  const empty = products.length === 0;
  const link = exportLink({ filename: 'stock.csv', columns: fileColumns(), records: products.map(fileRecord), disabled: empty });
  const headings = join(COLUMNS.map(({ key, header }) => html`<th data-col="${key}" scope="col">${header}</th>`));
  const rows = empty ? html`<tr class="report__empty"><td colspan="${COLUMNS.length}">No products in stock.</td></tr>` : join(products.map(bodyRow));
  return html`<section class="report">
<header class="report__head">
<h1 class="report__title">Stock report</h1>
<div class="report__actions">${new Markup(link)}</div>
</header>
<table class="report__table">
<caption class="report__caption">Stock by product</caption>
<thead><tr>${headings}</tr></thead>
<tbody>${rows}</tbody>
</table>
</section>`.text;
}
