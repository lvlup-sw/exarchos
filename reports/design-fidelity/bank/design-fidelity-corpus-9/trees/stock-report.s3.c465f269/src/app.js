/** The entry of the application. It gives the stored products to the report page. */
import { readStock } from './data/stock.js';
import { renderStockReport } from './report/stock-report.js';

/** Returns the HTML of the stock report for the stored products. */
export function renderApp() {
  return renderStockReport(readStock());
}
