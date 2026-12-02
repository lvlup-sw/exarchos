/** The hidden witness of the count and the label of the selection. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bulkSummary } from '../src/admin/members/model.js';

/** The viewer and a team of three. */
const OWNER = { id: 'm-1', role: 'owner' };
const TEAM = [
  { id: 'm-1', name: 'Dana', email: 'dana@x.example', role: 'owner' },
  { id: 'm-4', name: 'Priya', email: 'priya@x.example', role: 'member' },
  { id: 'm-5', name: 'Tomas', email: 'tomas@x.example', role: 'member' },
];

test('bulkSummary gives the singular label for one member', () => {
  const summary = bulkSummary(['m-4'], TEAM, OWNER);
  assert.equal(summary.count, 1);
  assert.equal(summary.label, '1 member selected');
});

test('bulkSummary gives the plural label for two members and for none', () => {
  assert.equal(bulkSummary(['m-4', 'm-5'], TEAM, OWNER).label, '2 members selected');
  assert.equal(bulkSummary([], TEAM, OWNER).label, '0 members selected');
  assert.equal(bulkSummary([], TEAM, OWNER).count, 0);
});

test('bulkSummary does not count an id that names no member', () => {
  const summary = bulkSummary(['m-4', 'gone', 'm-5', 'm-77'], TEAM, OWNER);
  assert.equal(summary.count, 2);
  assert.equal(summary.label, '2 members selected');
});
