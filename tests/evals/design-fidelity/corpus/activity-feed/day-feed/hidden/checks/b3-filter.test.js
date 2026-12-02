/**
 * The hidden witness of the filter. The filter is the kind of the query, and a missing
 * or unknown kind is the filter All.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters, feedStatus } from '../src/dashboard/activity.js';

/** One deploy and one note of the same day. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0' },
  { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated' },
];

/** Returns a ready state at UTC on 12 March 2026 with the two events. */
function state() {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events: EVENTS } };
}

/** Returns the id of each selected filter of a query. */
function selectedOf(query) {
  return feedFilters(state(), query).filter((filter) => filter.selected).map((filter) => filter.id);
}

test('a known kind shows the events of that kind only', () => {
  assert.deepEqual(feedDays(state(), { kind: 'note' }).map((entry) => entry.ids), [['n1']]);
  assert.deepEqual(selectedOf({ kind: 'note' }), ['note']);
});

test('a missing kind is the filter All', () => {
  assert.deepEqual(feedDays(state(), {}).map((entry) => entry.ids), [['n1', 'd1']]);
  assert.deepEqual(selectedOf({}), ['all']);
});

test('an unknown kind is the filter All', () => {
  for (const kind of ['deploys', 'DEPLOY', '', 'all']) {
    assert.deepEqual(feedDays(state(), { kind }).map((entry) => entry.ids), [['n1', 'd1']], `kind=${kind}`);
    assert.deepEqual(selectedOf({ kind }), ['all'], `kind=${kind}`);
    assert.equal(feedStatus(state(), { kind }), 'ready', `kind=${kind}`);
  }
});
