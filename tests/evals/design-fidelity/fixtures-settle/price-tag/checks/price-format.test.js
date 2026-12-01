/** A pinned test of the price text. The runner copies it to the gold directory of the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatPrice } from '../src/price.js';

test('formatPrice puts the currency code first', () => {
  assert.equal(formatPrice(1250), 'EUR 12.50');
  assert.equal(formatPrice(99, 'USD'), 'USD 0.99');
});

test('formatPrice rounds a part of a cent to the nearest cent', () => {
  assert.equal(formatPrice(1250.5), 'EUR 12.51');
  assert.equal(formatPrice(1250.4), 'EUR 12.50');
});
