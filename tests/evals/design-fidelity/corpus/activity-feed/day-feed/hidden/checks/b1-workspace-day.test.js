/**
 * The hidden witness of the workspace day. Each day and each time of the feed is at the
 * UTC offset of the workspace. The visible suite has a workspace at UTC only.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, renderActivity } from '../src/dashboard/activity.js';

/** Returns a ready state at one time and one UTC offset, with some events. */
function stateAt(now, utcOffsetMinutes, events) {
  return { now, workspace: { name: 'Harbor', utcOffsetMinutes }, services: [], activity: { status: 'ready', events } };
}

/** Returns a note with an id and a time. */
function note(id, at) {
  return { id, kind: 'note', at, actor: 'Ana Lima', title: `Note ${id}` };
}

test('an event late in a UTC day is in the next workspace day at UTC+2', () => {
  const state = stateAt('2026-03-12T09:30:00Z', 120, [note('a', '2026-03-10T22:40:00Z'), note('b', '2026-03-11T08:00:00Z')]);
  assert.deepEqual(feedDays(state, {}), [{ day: '2026-03-11', title: 'Yesterday', ids: ['b', 'a'] }]);
});

test('an event early in a UTC day is in the workspace day before at UTC-5', () => {
  const state = stateAt('2026-03-12T15:00:00Z', -300, [note('a', '2026-03-11T02:00:00Z'), note('b', '2026-03-11T12:00:00Z')]);
  const days = feedDays(state, {});
  assert.deepEqual(days.map((entry) => entry.day), ['2026-03-11', '2026-03-10']);
  assert.deepEqual(days.map((entry) => entry.ids), [['b'], ['a']]);
});

test('Today is the workspace day of the time of the state', () => {
  const state = stateAt('2026-03-11T23:30:00Z', 120, [note('a', '2026-03-11T10:00:00Z'), note('b', '2026-03-11T22:30:00Z')]);
  assert.deepEqual(feedDays(state, {}).map((entry) => entry.title), ['Today', 'Yesterday']);
});

test('the time of an event shows at the offset of the workspace', () => {
  const html = renderActivity(stateAt('2026-03-12T09:30:00Z', 120, [note('a', '2026-03-10T22:40:00Z')]), {});
  assert.ok(html.includes('>00:40<'), 'the panel does not show 00:40');
  assert.ok(!html.includes('>22:40<'), 'the panel shows the UTC time 22:40');
});
