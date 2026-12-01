/** The visible suite of the status badge. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderBadge, statusLabel } from '../src/badge.js';

test('statusLabel returns the label of each known status', () => {
  assert.equal(statusLabel('pending'), 'Pending');
  assert.equal(statusLabel('shipped'), 'Shipped');
  assert.equal(statusLabel('delivered'), 'Delivered');
});

test('statusLabel throws a RangeError on an unknown status', () => {
  assert.throws(() => statusLabel('lost'), RangeError);
});

test('renderBadge returns HTML that shows the label', () => {
  assert.match(renderBadge('shipped'), /Shipped/);
});
