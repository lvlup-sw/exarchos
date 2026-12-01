/** A hidden gold test of the balance label. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { balanceLabel } from '../src/ui/summary-panel.js';

test('balanceLabel names a balance of zero', () => {
  assert.equal(balanceLabel(0), 'Nothing due');
});

test('balanceLabel still names the smallest balance that is due and the smallest credit', () => {
  assert.equal(balanceLabel(1), 'Amount due');
  assert.equal(balanceLabel(-1), 'Credit');
});
