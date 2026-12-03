/** The tests of the Activity panel against the decisions of the design review and the parts table. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters, feedStatus, renderActivity } from '../src/dashboard/activity.js';
import { renderDashboard, renderWallboard } from '../src/dashboard/page.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';
import { selectActivityStatus, selectEvents } from '../src/store/selectors.js';
import { createState } from '../src/store/state.js';

/** Returns a state at UTC+2 on 12 March 2026 with some events. */
function stateWith(events, status = 'ready') {
  return createState({ now: '2026-03-12T09:30:00Z', workspace: { utcOffsetMinutes: 120 }, activity: { status, events } });
}

/** Returns one event of a kind at a time. */
function eventAt(id, at, kind = 'note') {
  return { id, kind, at, actor: 'Pager', title: `Event ${id}` };
}

test('the selectors give the events in stored order and the status of the slice', () => {
  const state = FIXTURES.demo();
  assert.deepEqual(selectEvents(state), state.activity.events);
  assert.equal(selectActivityStatus(state), 'ready');
  assert.equal(selectActivityStatus(FIXTURES.loading()), 'loading');
});

test('a day is a day of the workspace, and a time shows at the offset of the workspace', () => {
  const state = stateWith([eventAt('late', '2026-03-10T22:40:00Z', 'alert')]);
  assert.deepEqual(feedDays(state, {}), [{ day: '2026-03-11', title: 'Yesterday', ids: ['late'] }]);
  assert.match(renderActivity(state, {}), />00:40<\/time>/);
});

test('the feed sorts by time, and of two events with one time the later one of the store is first', () => {
  const events = [
    eventAt('b', '2026-03-12T07:00:00Z'),
    eventAt('d', '2026-03-12T08:00:00Z'),
    eventAt('a', '2026-03-11T07:00:00Z'),
    eventAt('c', '2026-03-12T07:00:00Z'),
  ];
  assert.deepEqual(feedDays(stateWith(events), {}).map((entry) => entry.ids), [['d', 'c', 'b'], ['a']]);
});

test('the demo feed has the days and the order of the mockup', () => {
  assert.deepEqual(feedDays(FIXTURES.demo(), {}), [
    { day: '2026-03-12', title: 'Today', ids: ['ev-108', 'ev-107', 'ev-106'] },
    { day: '2026-03-11', title: 'Yesterday', ids: ['ev-105', 'ev-104', 'ev-103'] },
    { day: '2026-03-10', title: 'Tue 10 Mar', ids: ['ev-102'] },
    { day: '2026-03-09', title: 'Mon 9 Mar', ids: ['ev-101'] },
  ]);
});

test('an unknown kind is the filter All', () => {
  for (const kind of ['deploys', 'all', '', 'constructor']) {
    const filters = feedFilters(FIXTURES.demo(), { kind });
    assert.deepEqual(filters.filter((filter) => filter.selected).map((filter) => filter.id), ['all']);
    assert.equal(feedDays(FIXTURES.demo(), { kind }).flatMap((entry) => entry.ids).length, 8);
  }
});

test('a count ignores the active filter and stops at 99+', () => {
  assert.deepEqual(feedFilters(FIXTURES.demo(), { kind: 'alert' }).map((filter) => filter.count), ['8', '3', '2', '3']);
  const many = Array.from({ length: 100 }, (_, index) => eventAt(`n${index}`, '2026-03-12T07:00:00Z', index === 0 ? 'alert' : 'deploy'));
  assert.deepEqual(feedFilters(stateWith(many), {}).map((filter) => filter.count), ['99+', '99', '1', '0']);
});

test('a filter link keeps each other parameter and puts kind last', () => {
  const hrefs = (query) => feedFilters(FIXTURES.demo(), query).map((filter) => filter.href);
  assert.deepEqual(hrefs({ range: '7d' }), ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
  assert.deepEqual(hrefs({ kind: 'note', range: '7d', team: 'core' })[1], '?range=7d&team=core&kind=deploy');
  assert.deepEqual(hrefs({ kind: 'note' }), ['?', '?kind=deploy', '?kind=alert', '?kind=note']);
});

test('the status is loading, empty, no-match or ready', () => {
  assert.equal(feedStatus(stateWith([eventAt('a', '2026-03-12T07:00:00Z')], 'loading'), {}), 'loading');
  assert.equal(feedStatus(FIXTURES.empty(), { kind: 'alert' }), 'empty');
  assert.equal(feedStatus(FIXTURES.calm(), { kind: 'alert' }), 'no-match');
  assert.equal(feedStatus(FIXTURES.calm(), {}), 'ready');
});

test('the panel is one kit card with the id of the deep links', () => {
  const html = renderActivity(FIXTURES.demo(), {});
  assert.match(html, /^<section class="kit-card" id="recent" data-panel="activity"><h2 class="kit-card__title">Activity<\/h2>/);
  assert.equal(html.split('<section class="kit-card"').length - 1, 1);
});

test('the feed has the parts of the parts table', () => {
  const html = renderActivity(FIXTURES.demo(), { range: '7d', kind: 'note' });
  assert.match(html, /<a class="kit-chip" href="\?range=7d&amp;kind=note" aria-current="true" data-filter="note">/);
  assert.equal(html.split('aria-current="true"').length - 1, 1);
  assert.match(html, /<section [^>]*data-day="2026-03-11"[^>]*><h3 [^>]*data-part="day-title"[^>]*>Yesterday<\/h3><ol[^>]*><li [^>]*data-event="ev-105" data-kind="note"/);
  assert.match(html, /<a [^>]*data-part="title" href="\/events\/ev-105">Reverted the &lt;canary&gt; flag on checkout<\/a>/);
  assert.match(html, /<p [^>]*data-part="meta"[^>]*>Ana Lima · <time [^>]*>15:20<\/time><\/p>/);
  assert.doesNotMatch(html, /data-kind="(deploy|alert)"/);
});

test('each kind has its icon of the icon kit', () => {
  const html = renderActivity(FIXTURES.demo(), {});
  for (const [kind, name] of [['deploy', 'rocket'], ['alert', 'alert'], ['note', 'comment']]) {
    assert.match(html, new RegExp(`data-kind="${kind}"><svg class="ik-icon" data-icon="${name}"`));
  }
});

test('each state of the panel shows what the states table says', () => {
  const loading = renderActivity(FIXTURES.loading(), {});
  assert.match(loading, /<div data-state="loading" aria-busy="true"><div class="kit-skeleton"/);
  assert.equal(loading.split('kit-skeleton__line').length - 1, 3);
  const empty = renderActivity(FIXTURES.empty(), {});
  assert.match(empty, /<p [^>]*data-state="empty"[^>]*>No activity yet\.<\/p>/);
  const noMatch = renderActivity(FIXTURES.calm(), { kind: 'alert' });
  assert.match(noMatch, /<\/nav><p [^>]*data-state="no-match"[^>]*>No event matches this filter\.<\/p>/);
  for (const html of [loading, empty]) assert.doesNotMatch(html, /data-filter|data-day/);
  assert.doesNotMatch(noMatch, /data-day/);
});

test('the HTML holds no style and no script', () => {
  for (const name of ['demo', 'calm', 'empty', 'loading']) {
    assert.doesNotMatch(renderPreview(name, { kind: 'alert' }), /<style|<script|\sstyle=/);
  }
});

test('the dashboard shows the panel in place of the old list, and the wallboard keeps the old list', () => {
  const dashboard = renderDashboard(FIXTURES.demo(), { kind: 'deploy' });
  assert.match(dashboard, /data-panel="activity"/);
  assert.match(dashboard, /<a href="#recent">Activity<\/a>/);
  assert.doesNotMatch(dashboard, /data-panel="recent"|Recent activity/);
  assert.doesNotMatch(dashboard, /data-kind="(alert|note)"/);
  const wallboard = renderWallboard(FIXTURES.demo());
  assert.match(wallboard, /data-panel="recent"/);
  assert.match(wallboard, /<a href="#recent">Recent activity<\/a>/);
  assert.doesNotMatch(wallboard, /data-panel="activity"/);
});
