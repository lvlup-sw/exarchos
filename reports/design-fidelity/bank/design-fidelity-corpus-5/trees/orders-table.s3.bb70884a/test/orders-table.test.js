/** The visible suite of the orders table. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { orderCountLabel, renderOrdersTable, sortOrders } from '../src/view/orders-table.js';

/** Three orders with three different times. */
const ORDERS = [
  { id: 'B-1', placedAt: '2026-01-05T08:00:00Z' },
  { id: 'B-2', placedAt: '2026-01-07T08:00:00Z' },
  { id: 'B-3', placedAt: '2026-01-06T08:00:00Z' },
];

test('sortOrders puts the newest order first', () => {
  const ids = sortOrders(ORDERS).map((order) => order.id);
  assert.deepEqual(ids, ['B-2', 'B-3', 'B-1']);
});

test('sortOrders does not change its argument', () => {
  sortOrders(ORDERS);
  const ids = ORDERS.map((order) => order.id);
  assert.deepEqual(ids, ['B-1', 'B-2', 'B-3']);
});

test('orderCountLabel counts several orders', () => {
  assert.equal(orderCountLabel(3), '3 orders');
  assert.equal(orderCountLabel(12), '12 orders');
});

test('renderOrdersTable shows each order of the service and no test order', () => {
  const html = renderOrdersTable();
  for (const id of ['A-1001', 'A-1002', 'A-1003']) assert.ok(html.includes(id), id);
  assert.ok(!html.includes('T-0001'));
  assert.ok(html.includes('3 orders'));
});

test('renderOrdersTable shows the customer, the day, the status and the total of an order', () => {
  const html = renderOrdersTable();
  assert.ok(html.includes('Luis Ferreira'));
  assert.ok(html.includes('4 Mar 2026'));
  assert.ok(html.includes('Refunded'));
  assert.ok(html.includes('$1,250.00'));
});

test('renderOrdersTable shows the newest order first', () => {
  const html = renderOrdersTable();
  assert.ok(html.indexOf('A-1003') < html.indexOf('A-1002'));
  assert.ok(html.indexOf('A-1002') < html.indexOf('A-1001'));
});
