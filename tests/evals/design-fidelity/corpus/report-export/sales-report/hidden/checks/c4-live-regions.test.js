/**
 * A hidden gold test of the source of the table rows. The harness copies it to `.gold/` in the tree.
 * The test copies the tree to a temp directory and writes other regions in the data module of the copy.
 * The page of the copy must then show those regions, and no region of the first data module.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';

/** The root of the tree under test. */
const TREE = path.resolve(import.meta.dirname, '..');

/** The directory names that the copy leaves out. */
const SKIPPED = ['.gold', '.git', 'node_modules'];

/** A data module with two other regions. Each amount is below one thousand, so no text of a revenue holds a comma. */
const OTHER_SALES = `
export const SALES_PERIOD = { key: '2026-04', label: 'April 2026' };

const SALES = [
  { region: 'Gamma', orders: 5, revenueCents: 30000 },
  { region: 'Delta', orders: 15, revenueCents: 10000 },
];

export function readSales() {
  return SALES.map((row) => ({ ...row }));
}
`;

const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-live-regions-'));

/** Returns the text of an HTML string with each tag removed. */
function textOf(html) {
  return html.replace(/<[^>]*>/g, ' ');
}

/** Returns the text of the page of a copy of the tree whose data module holds the other regions. */
async function pageTextWithOtherSales() {
  fs.cpSync(TREE, copy, { recursive: true, filter: (source) => !SKIPPED.includes(path.basename(source)) });
  fs.writeFileSync(path.join(copy, 'src/data/sales.js'), OTHER_SALES);
  const page = await import(pathToFileURL(path.join(copy, 'src/report/sales-report.js')).href);
  return textOf(await page.renderSalesReport());
}

after(() => {
  fs.rmSync(copy, { recursive: true, force: true });
});

test('renderSalesReport shows each region that readSales returns, and no other region', async () => {
  const text = await pageTextWithOtherSales();
  for (const cell of ['Gamma', 'Delta', '300.00', '100.00']) assert.ok(text.includes(cell), cell);
  for (const cell of ['North', 'South', 'East', 'West']) assert.ok(!text.includes(cell), cell);
});
