/**
 * The hidden witness of the filter links. A filter link does not hold the event, so a
 * filter closes the popover. In each other point the filters stay as they were.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters } from '../src/dashboard/activity.js';

/** Two deploys and one alert, as the store holds them. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0', services: [] },
  { id: 'a1', kind: 'alert', at: '2026-03-12T07:30:00Z', actor: 'Pager', title: 'Queue depth is high', services: [] },
  { id: 'd2', kind: 'deploy', at: '2026-03-12T08:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.1', services: [] },
];

/** Returns a ready state at UTC on 12 March 2026 with the three events. */
function state() {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events: EVENTS } };
}

/** Returns the link of each filter of a query, by filter id. */
function linksOf(query) {
  return Object.fromEntries(feedFilters(state(), query).map((filter) => [filter.id, filter.href]));
}

test('a filter link does not hold the event of the query', () => {
  assert.deepEqual(linksOf({ event: 'd1' }), { all: '?', deploy: '?kind=deploy', alert: '?kind=alert', note: '?kind=note' });
  assert.deepEqual(linksOf({ range: '7d', kind: 'deploy', event: 'd1' }), { all: '?range=7d', deploy: '?range=7d&kind=deploy', alert: '?range=7d&kind=alert', note: '?range=7d&kind=note' });
});

test('a filter link still keeps each other parameter and puts the kind last', () => {
  assert.deepEqual(linksOf({ kind: 'alert', range: '7d' }), { all: '?range=7d', deploy: '?range=7d&kind=deploy', alert: '?range=7d&kind=alert', note: '?range=7d&kind=note' });
});

test('the filters keep their labels, their counts and their selected filter with an open event', () => {
  const filters = feedFilters(state(), { kind: 'alert', event: 'a1' }).map(({ id, label, count, selected }) => ({ id, label, count, selected }));
  assert.deepEqual(filters, [
    { id: 'all', label: 'All', count: '3', selected: false },
    { id: 'deploy', label: 'Deploys', count: '2', selected: false },
    { id: 'alert', label: 'Alerts', count: '1', selected: true },
    { id: 'note', label: 'Notes', count: '0', selected: false },
  ]);
});
