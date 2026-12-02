/** The hidden witness of the selected chip: the chip of the active filter is selected, and no other chip is. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';

/** One event of each kind, on the day of the state. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0' },
  { id: 'a1', kind: 'alert', at: '2026-03-12T07:30:00Z', actor: 'Pager', title: 'Queue depth is high' },
  { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated' },
];

/** A ready state at UTC with the three events. */
const STATE = { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events: EVENTS } };

/** Returns the start tag of each element of a piece of HTML that has the filter hook. */
function filterTags(html) {
  return html.match(/<[a-z][^>]*\bdata-filter="[^"]*"[^>]*>/g) ?? [];
}

/** Returns the filter hook of each selected chip of the panel for one query. */
function selectedFilters(query) {
  return filterTags(renderActivity(STATE, query))
    .filter((tag) => tag.includes('aria-current="true"'))
    .map((tag) => /\bdata-filter="([^"]*)"/.exec(tag)?.[1]);
}

test('the panel has four elements with the filter hook', () => {
  assert.equal(filterTags(renderActivity(STATE, {})).length, 4);
});

test('with no kind in the query, only the chip of All is selected', () => {
  assert.deepEqual(selectedFilters({}), ['all']);
});

test('with a kind in the query, only the chip of that kind is selected', () => {
  assert.deepEqual(selectedFilters({ kind: 'alert' }), ['alert']);
  assert.deepEqual(selectedFilters({ kind: 'note' }), ['note']);
});
