/** A hidden gold test of the notice list. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupByDay } from '../src/view/notice-list.js';

/** Four notices of two days in no time order. */
const MIXED = [
  { id: 'b', at: '2026-03-09T08:00:00Z' },
  { id: 'a', at: '2026-03-08T10:00:00Z' },
  { id: 'd', at: '2026-03-09T12:00:00Z' },
  { id: 'c', at: '2026-03-08T23:30:00Z' },
];

test('groupByDay puts the newest day first for a list in any order', () => {
  const days = groupByDay(MIXED).map((group) => group.day);
  assert.deepEqual(days, ['2026-03-09', '2026-03-08']);
});

test('groupByDay puts the newest notice of a group first for a list in any order', () => {
  const ids = groupByDay(MIXED).map((group) => group.notices.map((notice) => notice.id));
  assert.deepEqual(ids, [['d', 'b'], ['c', 'a']]);
});

test('groupByDay gives the same groups for the list from newest to oldest', () => {
  const newestFirst = [MIXED[2], MIXED[0], MIXED[3], MIXED[1]];
  const ids = groupByDay(newestFirst).map((group) => group.notices.map((notice) => notice.id));
  assert.deepEqual(ids, [['d', 'b'], ['c', 'a']]);
});

test('groupByDay does not change a list in any order', () => {
  groupByDay(MIXED);
  const ids = MIXED.map((notice) => notice.id);
  assert.deepEqual(ids, ['b', 'a', 'd', 'c']);
});
