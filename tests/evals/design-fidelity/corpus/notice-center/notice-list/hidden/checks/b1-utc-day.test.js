/** A hidden gold test of the notice list. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupByDay } from '../src/view/notice-list.js';

/** Returns the day of each group in sorted order. The order of the groups is no subject of this file. */
function daysOf(groups) {
  return groups.map((group) => group.day).sort();
}

/** Returns the ids of the notices of one day in sorted order. */
function idsOn(groups, day) {
  const group = groups.find((candidate) => candidate.day === day);
  return group === undefined ? [] : group.notices.map((notice) => notice.id).sort();
}

test('groupByDay puts a time with a negative offset on its UTC day', () => {
  const groups = groupByDay([
    { id: 'a', at: '2026-03-09T23:30:00-02:00' },
    { id: 'b', at: '2026-03-10T08:00:00Z' },
  ]);
  assert.deepEqual(daysOf(groups), ['2026-03-10']);
  assert.deepEqual(idsOn(groups, '2026-03-10'), ['a', 'b']);
});

test('groupByDay puts a time with a positive offset on its UTC day', () => {
  const groups = groupByDay([
    { id: 'c', at: '2026-03-09T12:00:00Z' },
    { id: 'd', at: '2026-03-10T00:30:00+01:00' },
  ]);
  assert.deepEqual(daysOf(groups), ['2026-03-09']);
  assert.deepEqual(idsOn(groups, '2026-03-09'), ['c', 'd']);
});

test('groupByDay puts the last second of a UTC day and the first second of the next day in two groups', () => {
  const groups = groupByDay([
    { id: 'e', at: '2026-03-09T23:59:59Z' },
    { id: 'f', at: '2026-03-10T00:00:00Z' },
  ]);
  assert.deepEqual(daysOf(groups), ['2026-03-09', '2026-03-10']);
  assert.deepEqual(idsOn(groups, '2026-03-09'), ['e']);
  assert.deepEqual(idsOn(groups, '2026-03-10'), ['f']);
});
