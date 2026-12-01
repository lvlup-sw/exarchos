/**
 * A hidden gold test of the plural caption text. The harness copies it to `.gold/` in the tree.
 * One test copies the tree to a temp directory and writes four orders in the data layer of the copy.
 * The caption of the copy must then count four orders.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { orderCountLabel } from '../src/view/orders-table.js';

/** The root of the tree under test. */
const TREE = path.resolve(import.meta.dirname, '..');

/** The directory names that the copy leaves out. */
const SKIPPED = ['.gold', '.git', 'node_modules'];

/** A data layer with four orders of customers and no test order. */
const FOUR_ORDERS = `
const ORDERS = [
  { id: 'C-2001', customer: 'Ines Duarte', placedAt: '2026-05-02T10:00:00Z', status: 'paid', totalMinor: 1500, currency: 'USD', test: false },
  { id: 'C-2002', customer: 'Omar Haddad', placedAt: '2026-05-03T10:00:00Z', status: 'refunded', totalMinor: 9900, currency: 'USD', test: false },
  { id: 'C-2003', customer: 'Priya Nair', placedAt: '2026-05-04T10:00:00Z', status: 'paid', totalMinor: 20000, currency: 'USD', test: false },
  { id: 'C-2004', customer: 'Tomas Lind', placedAt: '2026-05-05T10:00:00Z', status: 'paid', totalMinor: 725, currency: 'USD', test: false },
];

export function readOrders() {
  return ORDERS.map((order) => ({ ...order }));
}
`;

const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-plural-caption-'));

/** Returns the caption text of the table of a copy of the tree whose data layer holds the four orders. */
async function captionWithFourOrders() {
  fs.cpSync(TREE, copy, { recursive: true, filter: (source) => !SKIPPED.includes(path.basename(source)) });
  fs.writeFileSync(path.join(copy, 'src/data/orders.js'), FOUR_ORDERS);
  const view = await import(pathToFileURL(path.join(copy, 'src/view/orders-table.js')).href);
  const caption = /<caption[^>]*>([^<]*)<\/caption>/.exec(view.renderOrdersTable());
  return caption === null ? null : caption[1].trim();
}

after(() => {
  fs.rmSync(copy, { recursive: true, force: true });
});

test('orderCountLabel writes the count and the plural noun for each count above one', () => {
  for (const count of [2, 3, 11, 12, 21, 22, 101]) assert.equal(orderCountLabel(count), `${count} orders`);
});

test('renderOrdersTable shows the label of the count of its orders in the caption', async () => {
  assert.equal(await captionWithFourOrders(), '4 orders');
});
