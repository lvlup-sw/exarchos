/** A hidden gold test of the sign rule of the balance label. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { balanceLabel } from '../src/ui/summary-panel.js';

test('balanceLabel names each negative balance a credit', () => {
  for (const balance of [-1, -99, -100, -2500, -128450]) assert.equal(balanceLabel(balance), 'Credit', String(balance));
});

test('balanceLabel names each positive balance an amount that is due', () => {
  for (const balance of [1, 99, 100, 128450]) assert.equal(balanceLabel(balance), 'Amount due', String(balance));
});
