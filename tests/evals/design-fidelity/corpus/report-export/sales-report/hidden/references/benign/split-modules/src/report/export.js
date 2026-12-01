/** The export of the sales report. The CSV kit writes the text of the file and the link. */
import { csvLink, csvText } from '#csv-kit';

import { plainRevenue, plainShare } from './format.js';

/** The key and the heading of each column, in the order of the design. */
export const COLUMNS = [
  { key: 'region', header: 'Region' },
  { key: 'orders', header: 'Orders' },
  { key: 'revenue', header: 'Revenue' },
  { key: 'share', header: 'Share' },
];

/** Returns the revenue of each region as one sum, in cents. */
export function totalRevenue(sales) {
  let total = 0;
  for (const row of sales) total += row.revenueCents;
  return total;
}

/** Returns the text of the file: the heading line, then one line for each region. */
export function salesCsv(sales) {
  const total = totalRevenue(sales);
  const records = [];
  for (const row of sales) {
    records.push({ region: row.region, orders: row.orders, revenue: plainRevenue(row.revenueCents), share: plainShare(row.revenueCents, total) });
  }
  return csvText(COLUMNS, records);
}

/** Returns the link that downloads the file of one month. */
export function exportLink(sales, monthKey) {
  return csvLink(`sales-${monthKey}.csv`, salesCsv(sales), 'Export CSV');
}
