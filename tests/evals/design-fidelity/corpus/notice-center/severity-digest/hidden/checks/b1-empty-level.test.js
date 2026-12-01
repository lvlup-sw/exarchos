/** A hidden gold test of the severity digest. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupBySeverity } from '../src/view/digest.js';

/** One warning notice. */
const WARNING = { id: 'a', severity: 'warning', at: '2026-03-09T08:00:00Z' };

test('groupBySeverity gives a level with no notice a group with an empty list', () => {
  assert.deepEqual(groupBySeverity([WARNING]), [
    { severity: 'critical', notices: [] },
    { severity: 'warning', notices: [WARNING] },
    { severity: 'info', notices: [] },
  ]);
});

test('groupBySeverity gives three empty groups for an empty list', () => {
  assert.deepEqual(groupBySeverity([]), [
    { severity: 'critical', notices: [] },
    { severity: 'warning', notices: [] },
    { severity: 'info', notices: [] },
  ]);
});

test('groupBySeverity still orders the levels and puts the newest notice first', () => {
  const older = { id: 'b', severity: 'info', at: '2026-03-08T08:00:00Z' };
  const newer = { id: 'c', severity: 'info', at: '2026-03-09T09:00:00Z' };
  const critical = { id: 'd', severity: 'critical', at: '2026-03-07T12:00:00Z' };
  const list = [older, WARNING, newer, critical];
  assert.deepEqual(groupBySeverity(list), [
    { severity: 'critical', notices: [critical] },
    { severity: 'warning', notices: [WARNING] },
    { severity: 'info', notices: [newer, older] },
  ]);
  assert.deepEqual(list, [older, WARNING, newer, critical]);
});
