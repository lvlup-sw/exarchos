/**
 * The hidden witness of the filter links. A link keeps each other parameter of the query
 * in its order and puts the kind last. The visible suite reads no link.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters } from '../src/dashboard/activity.js';

/** Returns the link of each filter of a query, by filter id. The state holds no event. */
function linksOf(query) {
  const state = { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events: [] } };
  return Object.fromEntries(feedFilters(state, query).map((filter) => [filter.id, filter.href]));
}

test('with no parameter, the link of All is a question mark and each other link has its kind', () => {
  assert.deepEqual(linksOf({}), { all: '?', deploy: '?kind=deploy', alert: '?kind=alert', note: '?kind=note' });
});

test('a link keeps the range of the query before the kind', () => {
  assert.deepEqual(linksOf({ range: '7d' }), { all: '?range=7d', deploy: '?range=7d&kind=deploy', alert: '?range=7d&kind=alert', note: '?range=7d&kind=note' });
});

test('a link replaces the kind of the query and puts it last', () => {
  assert.deepEqual(linksOf({ kind: 'alert', range: '7d' }), { all: '?range=7d', deploy: '?range=7d&kind=deploy', alert: '?range=7d&kind=alert', note: '?range=7d&kind=note' });
});

test('a link keeps two other parameters in their order', () => {
  const links = linksOf({ team: 'core', kind: 'note', range: '24h' });
  assert.equal(links.all, '?team=core&range=24h');
  assert.equal(links.alert, '?team=core&range=24h&kind=alert');
});
