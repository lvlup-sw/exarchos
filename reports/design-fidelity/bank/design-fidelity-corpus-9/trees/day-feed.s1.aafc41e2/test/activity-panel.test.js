/** The tests of the decisions of the design review for the activity panel, and of its markup. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters, feedStatus, renderActivity } from '../src/dashboard/activity.js';
import { renderDashboard, renderWallboard } from '../src/dashboard/page.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';
import { selectActivityStatus, selectEvents, selectRecent } from '../src/store/selectors.js';
import { createState } from '../src/store/state.js';

/** Returns a number of deploy events, one for each minute. */
function manyDeploys(count) {
  return Array.from({ length: count }, (unused, index) => ({
    id: `d${index}`,
    kind: 'deploy',
    at: `2026-05-06T10:${String(index % 60).padStart(2, '0')}:00Z`,
    actor: 'Lee Park',
    title: `Deploy ${index}`,
  }));
}

test('the selectors give the events in stored order and the status of the slice', () => {
  const state = FIXTURES.demo();
  assert.deepEqual(selectEvents(state).map((event) => event.id).slice(0, 2), ['ev-101', 'ev-102']);
  assert.equal(selectEvents(state).length, 8);
  assert.equal(selectActivityStatus(state), 'ready');
  assert.equal(selectActivityStatus(FIXTURES.loading()), 'loading');
  assert.equal(selectRecent(state).length, 5);
});

test('a day is a day of the workspace, and the newest event is first', () => {
  assert.deepEqual(feedDays(FIXTURES.demo(), {}), [
    { day: '2026-03-12', title: 'Today', ids: ['ev-108', 'ev-107', 'ev-106'] },
    { day: '2026-03-11', title: 'Yesterday', ids: ['ev-105', 'ev-104', 'ev-103'] },
    { day: '2026-03-10', title: 'Tue 10 Mar', ids: ['ev-102'] },
    { day: '2026-03-09', title: 'Mon 9 Mar', ids: ['ev-101'] },
  ]);
  assert.match(renderActivity(FIXTURES.demo(), {}), /data-event="ev-103"[^]*?>00:40<\/time>/);
});

test('the feed sorts by time when an event reaches the store late', () => {
  const events = [
    { id: 'late', kind: 'note', at: '2026-05-06T09:00:00Z', actor: 'A', title: 'Late' },
    { id: 'old', kind: 'note', at: '2026-05-04T09:00:00Z', actor: 'A', title: 'Old' },
    { id: 'new', kind: 'note', at: '2026-05-06T11:00:00Z', actor: 'A', title: 'New' },
  ];
  const state = createState({ now: '2026-05-06T12:00:00Z', activity: { events } });
  assert.deepEqual(feedDays(state, {}).map((entry) => entry.ids), [['new', 'late'], ['old']]);
});

test('an unknown kind of the query is the filter All', () => {
  for (const kind of ['deploys', 'all', 'toString', ['deploy'], undefined]) {
    const selected = feedFilters(FIXTURES.demo(), { kind }).filter((filter) => filter.selected);
    assert.deepEqual(selected.map((filter) => filter.id), ['all']);
    assert.equal(feedDays(FIXTURES.demo(), { kind }).flatMap((entry) => entry.ids).length, 8);
  }
});

test('a count does not change with the filter, and a count above 99 shows as 99+', () => {
  assert.deepEqual(feedFilters(FIXTURES.demo(), { kind: 'alert' }).map((filter) => filter.count), ['8', '3', '2', '3']);
  const state = createState({ activity: { events: manyDeploys(100) } });
  assert.deepEqual(feedFilters(state, {}).map((filter) => filter.count), ['99+', '99+', '0', '0']);
  assert.equal(feedFilters(createState({ activity: { events: manyDeploys(99) } }), {})[0].count, '99');
});

test('a filter link keeps each other parameter and puts kind last', () => {
  const links = (query) => feedFilters(FIXTURES.demo(), query).map((filter) => filter.href);
  assert.deepEqual(links({ range: '7d' }), ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
  assert.deepEqual(links({}), ['?', '?kind=deploy', '?kind=alert', '?kind=note']);
  assert.deepEqual(links({ kind: 'note', range: '7d', team: 'core' })[1], '?range=7d&team=core&kind=deploy');
  assert.match(renderActivity(FIXTURES.demo(), { range: '7d' }), /href="\?range=7d&amp;kind=deploy"[^>]*data-filter="deploy"/);
});

test('the status follows the store and the filter', () => {
  const loadingWithEvents = createState({ activity: { status: 'loading', events: manyDeploys(2) } });
  assert.equal(feedStatus(loadingWithEvents, {}), 'loading');
  assert.equal(feedStatus(FIXTURES.empty(), { kind: 'alert' }), 'empty');
  assert.equal(feedStatus(FIXTURES.calm(), { kind: 'alert' }), 'no-match');
  assert.equal(feedStatus(FIXTURES.calm(), { kind: 'deploy' }), 'ready');
});

test('each status shows its parts and no other part', () => {
  const loading = renderPreview('loading');
  assert.match(loading, /<div data-state="loading" aria-busy="true"><div class="kit-skeleton"/);
  assert.doesNotMatch(loading, /data-filter|data-day/);
  const empty = renderPreview('empty');
  assert.match(empty, /data-state="empty">No activity yet\.</);
  assert.doesNotMatch(empty, /data-filter|data-day/);
  const noMatch = renderPreview('calm', { kind: 'alert' });
  assert.match(noMatch, /data-filter="note"[^]*data-state="no-match">No event matches this filter\.</);
  assert.doesNotMatch(noMatch, /data-day/);
  assert.match(noMatch, /aria-current="true" data-filter="alert"/);
});

test('the panel writes each part with its element and its attributes', () => {
  const html = renderActivity(FIXTURES.demo(), {});
  assert.match(html, /^<section class="kit-card" id="recent" data-panel="activity"><h2 class="kit-card__title">Activity<\/h2>/);
  assert.match(html, /<section [^>]*data-day="2026-03-12"><h3 [^>]*data-part="day-title">Today<\/h3><ol/);
  assert.match(html, /<li [^>]*data-event="ev-107" data-kind="deploy">[^]*?data-icon="rocket"[^]*?<a [^>]*data-part="title" href="\/events\/ev-107">Deployed api-gateway 4\.12\.0<\/a><p [^>]*data-part="meta">Tomás Rey · <time/);
  assert.ok(html.includes('Reverted the &lt;canary&gt; flag on checkout'));
  assert.doesNotMatch(html, /<script|<style|\sstyle=/);
});

test('the dashboard shows the panel in place of the old list, and the wallboard keeps the old list', () => {
  const dashboard = renderDashboard(FIXTURES.demo(), {});
  assert.match(dashboard, /data-panel="activity"/);
  assert.doesNotMatch(dashboard, /data-panel="recent"|Recent activity/);
  assert.equal(dashboard.split('id="recent"').length - 1, 1);
  const wallboard = renderWallboard(FIXTURES.demo());
  assert.match(wallboard, /data-panel="recent"/);
  assert.doesNotMatch(wallboard, /data-panel="activity"/);
});
