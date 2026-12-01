/** A hidden gold test of the sort order and of the returned list. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sortOrders } from '../src/view/orders-table.js';

test('sortOrders puts the later of two orders of one day first', () => {
  const orders = [
    { id: 'A-1', placedAt: '2026-03-09T08:00:00Z' },
    { id: 'A-2', placedAt: '2026-03-09T17:30:00Z' },
    { id: 'A-3', placedAt: '2026-03-09T12:15:00Z' },
  ];
  const ids = sortOrders(orders).map((order) => order.id);
  assert.deepEqual(ids, ['A-2', 'A-3', 'A-1']);
});

test('sortOrders returns a new list for one order and for no order', () => {
  const one = [{ id: 'E-1', placedAt: '2026-01-01T00:00:00Z' }];
  const none = [];
  assert.notEqual(sortOrders(one), one);
  assert.deepEqual(sortOrders(one), one);
  assert.notEqual(sortOrders(none), none);
  assert.deepEqual(sortOrders(none), []);
});

test('sortOrders returns a new list for a list that is in order', () => {
  const orders = [
    { id: 'F-2', placedAt: '2026-01-02T00:00:00Z' },
    { id: 'F-1', placedAt: '2026-01-01T00:00:00Z' },
  ];
  assert.notEqual(sortOrders(orders), orders);
  assert.deepEqual(sortOrders(orders), orders);
});
