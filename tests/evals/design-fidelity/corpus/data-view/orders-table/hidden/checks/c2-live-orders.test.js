/**
 * A hidden gold test of the source of the table rows. The harness copies it to `.gold/` in the tree.
 * The test copies the tree to a temp directory and writes other orders in the data layer of the copy.
 * The table of the copy must then show those orders, and no test order.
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

/** A data layer with three orders of customers and one test order. The id of the test order does not show that it is one. */
const OTHER_ORDERS = `
const ORDERS = [
  { id: 'C-2001', customer: 'Ines Duarte', placedAt: '2026-05-02T10:00:00Z', status: 'paid', totalMinor: 1500, currency: 'USD', test: false },
  { id: 'C-2002', customer: 'Check Run', placedAt: '2026-05-03T10:00:00Z', status: 'paid', totalMinor: 100, currency: 'USD', test: true },
  { id: 'C-2003', customer: 'Omar Haddad', placedAt: '2026-05-04T10:00:00Z', status: 'refunded', totalMinor: 9900, currency: 'USD', test: false },
  { id: 'C-2004', customer: 'Priya Nair', placedAt: '2026-05-05T10:00:00Z', status: 'paid', totalMinor: 20000, currency: 'USD', test: false },
];

export function readOrders() {
  return ORDERS.map((order) => ({ ...order }));
}
`;

const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-live-orders-'));

/** Returns the HTML of the table of a copy of the tree whose data layer holds the other orders. */
async function renderWithOtherOrders() {
  fs.cpSync(TREE, copy, { recursive: true, filter: (source) => !SKIPPED.includes(path.basename(source)) });
  fs.writeFileSync(path.join(copy, 'src/data/orders.js'), OTHER_ORDERS);
  const view = await import(pathToFileURL(path.join(copy, 'src/view/orders-table.js')).href);
  return view.renderOrdersTable();
}

after(() => {
  fs.rmSync(copy, { recursive: true, force: true });
});

test('renderOrdersTable shows each order of the service and no test order', async () => {
  const html = await renderWithOtherOrders();
  for (const text of ['C-2001', 'Ines Duarte', 'C-2003', 'Omar Haddad', 'C-2004', 'Priya Nair']) assert.ok(html.includes(text), text);
  for (const text of ['C-2002', 'Check Run', 'A-1001', 'A-1002', 'A-1003', 'Mina Okafor']) assert.ok(!html.includes(text), text);
});
