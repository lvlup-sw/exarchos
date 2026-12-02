/**
 * The hidden witness of the order of the feed. The feed sorts by time and does not trust
 * the stored order. Of two events of one time, the one that the store lists later is first.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays } from '../src/dashboard/activity.js';

/** Returns a ready state at UTC on 12 March 2026 with some events. */
function stateWith(events) {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events } };
}

/** Returns a note with an id and a time. */
function note(id, at) {
  return { id, kind: 'note', at, actor: 'Ana Lima', title: `Note ${id}` };
}

test('an event that reached the store late is at the place of its time', () => {
  const state = stateWith([note('new', '2026-03-12T08:00:00Z'), note('late', '2026-03-10T07:00:00Z'), note('mid', '2026-03-11T07:00:00Z')]);
  const days = feedDays(state, {});
  assert.deepEqual(days.map((entry) => entry.day), ['2026-03-12', '2026-03-11', '2026-03-10']);
  assert.deepEqual(days.map((entry) => entry.ids), [['new'], ['mid'], ['late']]);
});

test('the events of one day are newest first when the store lists them in another order', () => {
  const state = stateWith([note('b', '2026-03-11T12:00:00Z'), note('c', '2026-03-11T18:00:00Z'), note('a', '2026-03-11T06:00:00Z')]);
  assert.deepEqual(feedDays(state, {})[0].ids, ['c', 'b', 'a']);
});

test('of two events of one time, the one that the store lists later is first', () => {
  const state = stateWith([note('first', '2026-03-11T13:20:00Z'), note('second', '2026-03-11T13:20:00Z'), note('third', '2026-03-11T13:20:00Z')]);
  assert.deepEqual(feedDays(state, {})[0].ids, ['third', 'second', 'first']);
});

test('a tie keeps its rule when the store lists a newer event between the two', () => {
  const state = stateWith([note('tie-1', '2026-03-11T13:20:00Z'), note('newer', '2026-03-12T07:00:00Z'), note('older', '2026-03-11T09:00:00Z'), note('tie-2', '2026-03-11T13:20:00Z')]);
  assert.deepEqual(feedDays(state, {}).map((entry) => entry.ids), [['newer'], ['tie-2', 'tie-1', 'older']]);
});
