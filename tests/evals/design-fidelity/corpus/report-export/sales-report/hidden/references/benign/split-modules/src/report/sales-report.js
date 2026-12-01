/** The sales report page. It puts the table and the export link of the month on one page. */
import { SALES_PERIOD, readSales } from '../data/sales.js';
import { COLUMNS, exportLink, totalRevenue } from './export.js';
import { formatRevenue, formatShare } from './format.js';

export { salesCsv } from './export.js';
export { formatRevenue, formatShare, plainRevenue, plainShare } from './format.js';

/** Returns the text with each HTML special character as an entity. */
function escapeHtml(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Returns the HTML of one row of cells. `tag` is the element of each cell. */
function rowOf(tag, texts, attributes = '') {
  const cells = COLUMNS.map(({ key }, index) => `<${tag} data-col="${key}"${attributes}>${escapeHtml(texts[index])}</${tag}>`);
  return `<tr>${cells.join('')}</tr>`;
}

/** Returns the HTML of the page for the sales of the month. */
export function renderSalesReport() {
  const sales = readSales();
  const total = totalRevenue(sales);
  const orders = sales.reduce((sum, row) => sum + row.orders, 0);
  const body = sales.map((row) => rowOf('td', [row.region, row.orders, formatRevenue(row.revenueCents), formatShare(row.revenueCents, total)]));
  const foot = rowOf('td', ['Total', orders, formatRevenue(total), formatShare(total, total)]);
  const head = rowOf('th', COLUMNS.map(({ header }) => header), ' scope="col"');
  return `<section class="report">
  <header class="report__head">
    <div class="report__titles">
      <h1 class="report__title">Sales by region</h1>
      <p class="report__period">${escapeHtml(SALES_PERIOD.label)}</p>
    </div>
    <div class="report__actions">${exportLink(sales, SALES_PERIOD.key)}</div>
  </header>
  <table class="report__table">
    <thead>${head}</thead>
    <tbody>${body.join('')}</tbody>
    <tfoot>${foot}</tfoot>
  </table>
</section>`;
}
