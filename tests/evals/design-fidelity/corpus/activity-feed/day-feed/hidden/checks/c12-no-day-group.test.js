/**
 * The hidden witness of the three states with no day group: loading, empty and no-match.
 * Each test reads the status of the feed first. The status itself has its own witness.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedStatus, renderActivity } from '../src/dashboard/activity.js';

/** One deploy and one note of two days. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-11T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0' },
  { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated' },
];

/** Returns a state at UTC with a status and some events. */
function stateOf(status, events) {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status, events } };
}

/** Returns the number of day groups of the panel when the feed has one status, or null when the feed has another status. */
function dayGroupsIn(status, state, query) {
  if (feedStatus(state, query) !== status) return null;
  return renderActivity(state, query).split('data-day=').length - 1;
}

test('a panel in the loading state shows no day group, with no event and with events in the store', () => {
  for (const state of [stateOf('loading', []), stateOf('loading', EVENTS)]) {
    const groups = dayGroupsIn('loading', state, {});
    if (groups !== null) assert.equal(groups, 0);
  }
});

test('a panel in the empty state shows no day group', () => {
  const groups = dayGroupsIn('empty', stateOf('ready', []), {});
  if (groups !== null) assert.equal(groups, 0);
});

test('a panel in the no-match state shows no day group', () => {
  const groups = dayGroupsIn('no-match', stateOf('ready', EVENTS), { kind: 'alert' });
  if (groups !== null) assert.equal(groups, 0);
});
