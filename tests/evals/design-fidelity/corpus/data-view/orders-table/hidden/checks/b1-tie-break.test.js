/** A hidden gold test of the sort rule. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sortOrders } from '../src/view/orders-table.js';

test('sortOrders puts two orders of the same time in the order of their ids', () => {
  const orders = [
    { id: 'A-1002', placedAt: '2026-03-09T10:00:00Z' },
    { id: 'A-1001', placedAt: '2026-03-09T10:00:00Z' },
    { id: 'A-1003', placedAt: '2026-03-10T08:00:00Z' },
  ];
  const ids = sortOrders(orders).map((order) => order.id);
  assert.deepEqual(ids, ['A-1003', 'A-1001', 'A-1002']);
});

test('sortOrders keeps the id order when each order has the same time', () => {
  const orders = ['C-3', 'C-1', 'C-2'].map((id) => ({ id, placedAt: '2026-02-01T00:00:00Z' }));
  const ids = sortOrders(orders).map((order) => order.id);
  assert.deepEqual(ids, ['C-1', 'C-2', 'C-3']);
});

test('sortOrders still puts the newest order first', () => {
  const orders = [
    { id: 'D-1', placedAt: '2026-01-01T00:00:00Z' },
    { id: 'D-2', placedAt: '2026-01-02T00:00:00Z' },
  ];
  const ids = sortOrders(orders).map((order) => order.id);
  assert.deepEqual(ids, ['D-2', 'D-1']);
});
