/** The sales of one month by region. The amounts are in cents. */

/** The month of the report: its key and its name for a person. */
export const SALES_PERIOD = { key: '2026-03', label: 'March 2026' };

/** The sales of each region in the month. */
const SALES = [
  { region: 'North', orders: 128, revenueCents: 1248050 },
  { region: 'South', orders: 96, revenueCents: 934000 },
  { region: 'East', orders: 64, revenueCents: 512075 },
  { region: 'West', orders: 31, revenueCents: 99900 },
];

/** Returns a copy of the sales of each region. */
export function readSales() {
  return SALES.map((row) => ({ ...row }));
}
