/** The stock of the warehouse. Each amount is in cents. */

/** The stored products, as the inventory system gives them. */
const STOCK = [
  { sku: 'KB-104', name: 'Keyboard, wired', quantity: 1250, reorderLevel: 400, unitCostCents: 1890, stockValueCents: 2362500 },
  { sku: 'MS-220', name: 'Mouse', quantity: 38, reorderLevel: 150, unitCostCents: 950, stockValueCents: 36100 },
  { sku: 'HD-310', name: 'Headset', quantity: 12, reorderLevel: 60, unitCostCents: 4200, stockValueCents: 50400 },
  { sku: 'DK-015', name: 'Dock', quantity: 640, reorderLevel: 100, unitCostCents: 12900, stockValueCents: 8256000 },
];

/** Returns a copy of each stored product. */
export function readStock() {
  return STOCK.map((product) => ({ ...product }));
}
