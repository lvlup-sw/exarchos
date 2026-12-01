/** A hidden gold test of the notice list. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { severityOf } from '../src/view/notice-list.js';

test('severityOf gives info for a value that is no level', () => {
  assert.equal(severityOf('fatal'), 'info');
  assert.equal(severityOf('debug'), 'info');
  assert.equal(severityOf(''), 'info');
});

test('severityOf gives info for a missing value', () => {
  assert.equal(severityOf(undefined), 'info');
  assert.equal(severityOf(null), 'info');
});

test('severityOf still keeps the three levels', () => {
  for (const level of ['info', 'warning', 'critical']) assert.equal(severityOf(level), level);
});
