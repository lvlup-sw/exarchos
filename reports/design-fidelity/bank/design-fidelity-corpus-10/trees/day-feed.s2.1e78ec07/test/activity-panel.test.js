/** The tests of the decisions of the design review for the Activity panel, and of its markup. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { feedDays, feedFilters, feedStatus, renderActivity } from '../src/dashboard/activity.js';
import { renderDashboard, renderWallboard } from '../src/dashboard/page.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';
import { selectActivityStatus, selectEvents, selectRecent } from '../src/store/selectors.js';
import { createState } from '../src/store/state.js';

/** Returns a state of a workspace at UTC+2 at noon UTC of 6 May 2026, with some events. */
function stateWith(events, status = 'ready') {
  return createState({ now: '2026-05-06T12:00:00Z', workspace: { utcOffsetMinutes: 120 }, activity: { status, events } });
}

/** Returns one event. Each field that the caller does not give takes a default. */
function event(id, at, kind = 'note') {
  return { id, kind, at, actor: 'Lee Park', title: `Event ${id}` };
}

/** Returns each match of a pattern in a text, as the first group of the match. */
function captures(text, pattern) {
  return [...text.matchAll(pattern)].map((match) => match[1]);
}

test('the selectors give the events in stored order and the status of the slice', () => {
  const state = FIXTURES.demo();
  assert.deepEqual(selectEvents(state), state.activity.events);
  assert.notEqual(selectEvents(state)[0], state.activity.events[0]);
  assert.equal(selectActivityStatus(state), 'ready');
  assert.equal(selectActivityStatus(FIXTURES.loading()), 'loading');
  assert.deepEqual(selectRecent(state).map((entry) => entry.id), ['ev-104', 'ev-105', 'ev-106', 'ev-107', 'ev-108']);
});

test('a day is a day of the workspace, and the newest event is first', () => {
  assert.deepEqual(feedDays(FIXTURES.demo(), {}), [
    { day: '2026-03-12', title: 'Today', ids: ['ev-108', 'ev-107', 'ev-106'] },
    { day: '2026-03-11', title: 'Yesterday', ids: ['ev-105', 'ev-104', 'ev-103'] },
    { day: '2026-03-10', title: 'Tue 10 Mar', ids: ['ev-102'] },
    { day: '2026-03-09', title: 'Mon 9 Mar', ids: ['ev-101'] },
  ]);
  const html = renderActivity(FIXTURES.demo(), {});
  assert.match(html, /data-event="ev-103"[^]*?High error rate on checkout[^]*?>00:40<\/time>/);
});

test('the feed sorts by time when the store holds the events out of order', () => {
  const events = [event('late', '2026-05-06T09:00:30Z'), event('old', '2026-05-04T23:30:00Z'), event('early', '2026-05-06T09:00:10Z'), event('twin', '2026-05-06T09:00:30Z')];
  assert.deepEqual(feedDays(stateWith(events), {}), [
    { day: '2026-05-06', title: 'Today', ids: ['twin', 'late', 'early'] },
    { day: '2026-05-05', title: 'Yesterday', ids: ['old'] },
  ]);
});

test('a missing kind or an unknown kind is the filter All', () => {
  const state = FIXTURES.demo();
  for (const query of [{}, { kind: 'deploys' }, { kind: 'all' }, { kind: 'constructor' }, { kind: ['deploy'] }, undefined]) {
    assert.deepEqual(feedFilters(state, query).filter((filter) => filter.selected).map((filter) => filter.id), ['all']);
    assert.equal(feedDays(state, query).flatMap((entry) => entry.ids).length, 8);
  }
});

test('a count does not change with the filter, and a count above 99 shows as 99+', () => {
  assert.deepEqual(feedFilters(FIXTURES.demo(), { kind: 'alert' }).map((filter) => filter.count), ['8', '3', '2', '3']);
  const many = Array.from({ length: 100 }, (unused, index) => event(`d${index}`, '2026-05-06T09:00:00Z', 'deploy'));
  const counts = feedFilters(stateWith([...many.slice(1), event('n', '2026-05-06T09:00:00Z')]), {}).map((filter) => filter.count);
  assert.deepEqual(counts, ['99+', '99', '0', '1']);
  assert.equal(feedFilters(stateWith(many), {})[1].count, '99+');
});

test('a filter link keeps each other parameter and puts the kind last', () => {
  const hrefs = (query) => feedFilters(FIXTURES.demo(), query).map((filter) => filter.href);
  assert.deepEqual(hrefs({ range: '7d' }), ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
  assert.deepEqual(hrefs({ kind: 'alert', range: '7d', team: 'a b&c' }).slice(0, 2), ['?range=7d&team=a+b%26c', '?range=7d&team=a+b%26c&kind=deploy']);
  assert.deepEqual(hrefs({}), ['?', '?kind=deploy', '?kind=alert', '?kind=note']);
  assert.match(renderActivity(FIXTURES.demo(), { range: '7d' }), /href="\?range=7d&amp;kind=deploy"[^>]* data-filter="deploy"/);
});

test('the status is loading while the store loads, also when the store holds events', () => {
  assert.equal(feedStatus(stateWith([event('a', '2026-05-06T09:00:00Z')], 'loading'), {}), 'loading');
  assert.equal(feedStatus(stateWith([]), { kind: 'alert' }), 'empty');
  assert.equal(feedStatus(FIXTURES.calm(), { kind: 'alert' }), 'no-match');
  assert.equal(feedStatus(FIXTURES.calm(), { kind: 'note' }), 'ready');
});

test('the panel is one kit card with the id of the old list', () => {
  const html = renderActivity(FIXTURES.demo(), {});
  assert.match(html, /^<section class="kit-card" id="recent" data-panel="activity"><h2 class="kit-card__title">Activity<\/h2>/);
  assert.equal(html.split('<section class="kit-card"').length - 1, 1);
});

test('the feed has each part of the markup table', () => {
  const html = renderActivity(FIXTURES.demo(), { kind: 'note' });
  assert.deepEqual(captures(html, /data-filter="([^"]*)"/g), ['all', 'deploy', 'alert', 'note']);
  assert.deepEqual(captures(html, /<a class="kit-chip"[^>]*aria-current="true"[^>]*data-filter="([^"]*)"/g), ['note']);
  assert.deepEqual(captures(html, /<section[^>]*data-day="([^"]*)"[^>]*><h3[^>]*data-part="day-title"/g), ['2026-03-12', '2026-03-11', '2026-03-09']);
  assert.deepEqual(captures(html, /<li[^>]*data-event="([^"]*)"[^>]*data-kind="note"/g), ['ev-108', 'ev-105', 'ev-101']);
  assert.match(html, /<a[^>]*data-part="title" href="\/events\/ev-105">Reverted the &lt;canary&gt; flag on checkout<\/a>/);
  assert.match(html, /<p[^>]*data-part="meta">Ana Lima · <time[^>]*>15:20<\/time><\/p>/);
  assert.doesNotMatch(html, /<canary>/);
});

test('each kind of event has its icon', () => {
  const html = renderActivity(FIXTURES.demo(), {});
  assert.deepEqual(new Set(captures(html, /data-kind="deploy"><svg[^>]*data-icon="([^"]*)"/g)), new Set(['rocket']));
  assert.deepEqual(new Set(captures(html, /data-kind="alert"><svg[^>]*data-icon="([^"]*)"/g)), new Set(['alert']));
  assert.deepEqual(new Set(captures(html, /data-kind="note"><svg[^>]*data-icon="([^"]*)"/g)), new Set(['comment']));
});

test('the loading, empty and no-match states show no day group', () => {
  const loading = renderActivity(stateWith([event('a', '2026-05-06T09:00:00Z')], 'loading'), {});
  assert.match(loading, /<div data-state="loading" aria-busy="true"><div class="kit-skeleton"/);
  assert.equal(loading.split('kit-skeleton__line').length - 1, 3);
  const empty = renderActivity(FIXTURES.empty(), {});
  assert.match(empty, /<p[^>]*data-state="empty">No activity yet\.<\/p>/);
  const noMatch = renderActivity(FIXTURES.calm(), { kind: 'alert' });
  assert.match(noMatch, /<\/nav><p[^>]*data-state="no-match">No event matches this filter\.<\/p>/);
  assert.equal(noMatch.split('data-filter=').length - 1, 4);
  for (const html of [loading, empty]) assert.doesNotMatch(html, /data-filter=|data-day=/);
  assert.doesNotMatch(noMatch, /data-day=/);
});

test('the HTML holds no style and no script', () => {
  for (const name of ['demo', 'calm', 'empty', 'loading']) {
    assert.doesNotMatch(renderPreview(name, { kind: 'alert' }), /<style|<script|\sstyle=/);
  }
});

test('the dashboard shows the panel in place of the old list, and the wallboard keeps the old list', () => {
  const dashboard = renderDashboard(FIXTURES.demo(), { kind: 'deploy' });
  assert.match(dashboard, /data-panel="activity"/);
  assert.doesNotMatch(dashboard, /data-panel="recent"|recent__|legacy/);
  assert.equal(dashboard.split('id="recent"').length - 1, 1);
  assert.deepEqual(captures(dashboard, /data-event="([^"]*)"/g), ['ev-107', 'ev-104', 'ev-102']);
  const wallboard = renderWallboard(FIXTURES.demo());
  assert.match(wallboard, /data-panel="recent"/);
  assert.match(wallboard, /href="\/legacy\/recent\.css"/);
  assert.doesNotMatch(wallboard, /data-panel="activity"|dash-activity/);
});

test('each colour and each length of the dashboard stylesheet is a token', () => {
  const css = readFileSync(new URL('../src/dashboard/dashboard.css', import.meta.url), 'utf8');
  const tokens = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');
  const rules = css.replace(/@media[^{]*\{/g, '');
  assert.deepEqual(captures(rules, /(#[0-9a-f]{3,8}\b|\b\d*\.?\d+(?:px|rem|em)\b)/gi).filter((value) => value !== '1px'), []);
  for (const name of new Set(captures(css, /var\((--[a-z0-9-]+)\)/g))) assert.ok(tokens.includes(`${name}:`), `${name} is no token`);
  assert.match(css, /@media \(max-width: 719px\) \{[^]*\.dash-activity__row \{\s*padding: var\(--space-3\);/);
});
