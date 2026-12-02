/**
 * The hidden witness of the counts. A count reads each event of the store, also when a
 * filter is active. A count above 99 shows as `99+`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters } from '../src/dashboard/activity.js';

/** Returns a ready state at UTC with a number of events of each kind. */
function stateOf({ deploy = 0, alert = 0, note = 0 }) {
  const events = [];
  for (const [kind, count] of Object.entries({ deploy, alert, note })) {
    for (let index = 0; index < count; index += 1) {
      events.push({ id: `${kind}-${index}`, kind, at: '2026-03-11T10:00:00Z', actor: 'Pager', title: `${kind} ${index}` });
    }
  }
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events } };
}

/** Returns the count of each filter of a state and a query, by filter id. */
function countsOf(state, query) {
  return Object.fromEntries(feedFilters(state, query).map((filter) => [filter.id, filter.count]));
}

test('a count does not change when a filter is active', () => {
  const state = stateOf({ deploy: 2, alert: 1, note: 4 });
  const wanted = { all: '7', deploy: '2', alert: '1', note: '4' };
  assert.deepEqual(countsOf(state, {}), wanted);
  assert.deepEqual(countsOf(state, { kind: 'alert' }), wanted);
  assert.deepEqual(countsOf(state, { kind: 'note' }), wanted);
});

test('a count of 99 shows as 99', () => {
  assert.deepEqual(countsOf(stateOf({ deploy: 99 }), {}), { all: '99', deploy: '99', alert: '0', note: '0' });
});

test('a count of 100 shows as 99+', () => {
  assert.deepEqual(countsOf(stateOf({ deploy: 100 }), {}), { all: '99+', deploy: '99+', alert: '0', note: '0' });
});

test('the count of All reads each event', () => {
  assert.deepEqual(countsOf(stateOf({ deploy: 60, alert: 30, note: 60 }), {}), { all: '99+', deploy: '60', alert: '30', note: '60' });
});
