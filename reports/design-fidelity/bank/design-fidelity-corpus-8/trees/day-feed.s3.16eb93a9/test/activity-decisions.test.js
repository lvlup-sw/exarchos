/** The tests of the decisions of the design review for the Activity panel. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters, feedStatus, renderActivity } from '../src/dashboard/activity.js';
import { renderDashboard, renderWallboard } from '../src/dashboard/page.js';
import { FIXTURES } from '../src/store/fixtures.js';
import { createState } from '../src/store/state.js';

test('the demo feed groups by workspace day and sorts by time with the later stored event first', () => {
  assert.deepEqual(feedDays(FIXTURES.demo(), {}).map((entry) => entry.ids), [
    ['ev-108', 'ev-107', 'ev-106'],
    ['ev-105', 'ev-104', 'ev-103'],
    ['ev-102'],
    ['ev-101'],
  ]);
  assert.ok(renderActivity(FIXTURES.demo(), {}).includes('>00:40</time>'));
});

test('filter links keep the query and an unknown kind is All', () => {
  const filters = feedFilters(FIXTURES.demo(), { range: '7d', kind: 'deploys' });
  assert.deepEqual(filters.map((filter) => filter.href), ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
  assert.equal(filters[0].selected, true);
  assert.equal(feedFilters(FIXTURES.demo(), {})[0].href, '?');
});

test('a count above 99 shows as 99+', () => {
  const events = Array.from({ length: 120 }, (_, index) => ({ id: `e${index}`, kind: 'note', at: '2026-01-01T00:00:00Z', actor: 'A', title: 'T' }));
  assert.equal(feedFilters(createState({ activity: { events } }), {})[0].count, '99+');
});

test('the status follows the decisions of the review', () => {
  assert.equal(feedStatus(createState({ activity: { status: 'loading', events: [{ id: 'a', kind: 'note', at: '2026-01-01T00:00:00Z', actor: 'A', title: 'T' }] } }), {}), 'loading');
  assert.equal(feedStatus(FIXTURES.calm(), { kind: 'alert' }), 'no-match');
  assert.equal(feedStatus(FIXTURES.empty(), {}), 'empty');
});

test('the dashboard shows the panel with the id recent and the wallboard keeps the old list', () => {
  assert.match(renderDashboard(FIXTURES.demo(), {}), /id="recent" data-panel="activity"/);
  assert.doesNotMatch(renderWallboard(FIXTURES.demo()), /data-panel="activity"/);
  assert.ok(renderActivity(FIXTURES.demo(), {}).includes('Reverted the &lt;canary&gt; flag'));
});
