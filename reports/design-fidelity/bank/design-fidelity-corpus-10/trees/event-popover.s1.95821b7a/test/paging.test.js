/** The tests of the paging of the activity panel and of the links on a page other than the first. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters, feedPager, renderActivity } from '../src/dashboard/activity.js';
import { closeHref, eventHref } from '../src/dashboard/event-detail.js';
import { createState } from '../src/store/state.js';

/** Returns 45 events, one a minute, where every third one is an alert and the rest are deploys. */
function events() {
  return Array.from({ length: 45 }, (_, index) => ({
    id: `e${index + 1}`,
    kind: index % 3 === 0 ? 'alert' : 'deploy',
    at: new Date(Date.UTC(2026, 4, 6, 8, index)).toISOString(),
    actor: 'Lee Park',
    title: `Event ${index + 1}`,
    detail: 'Detail.',
    services: ['search'],
  }));
}

/** Returns a ready state with the 45 events. */
function state() {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: events() } });
}

/** Returns the ids of the rows that a query shows. */
function ids(query) {
  return feedDays(state(), query).flatMap((day) => day.ids);
}

test('a page holds 20 events, newest first, and the last page holds the rest', () => {
  assert.deepEqual(ids({}), Array.from({ length: 20 }, (_, i) => `e${45 - i}`));
  assert.deepEqual(ids({ page: '2' }), Array.from({ length: 20 }, (_, i) => `e${25 - i}`));
  assert.deepEqual(ids({ page: '3' }), Array.from({ length: 5 }, (_, i) => `e${5 - i}`));
});

test('a missing, malformed or out of range page shows the first page', () => {
  const first = ids({});
  for (const page of ['0', '4', '-1', 'x', '2.5', '']) assert.deepEqual(ids({ page }), first);
});

test('paging works with a kind filter', () => {
  const deploys = ids({ kind: 'deploy', page: '2' });
  assert.equal(deploys.length, 10);
  assert.ok(deploys.every((id) => Number(id.slice(1)) % 3 !== 1));
  assert.deepEqual(ids({ kind: 'alert', page: '2' }), ids({ kind: 'alert' }));
});

test('the pager links keep the filter, drop the event and leave out page 1', () => {
  const query = { kind: 'deploy', page: '2', event: 'e30' };
  const pager = feedPager(state(), query);
  assert.equal(pager.newer, '?kind=deploy');
  assert.equal(pager.older, null);
  assert.equal(feedPager(state(), { page: '2', event: 'e30' }).older, '?page=3');
  assert.equal(feedPager(state(), {}).newer, null);
  assert.equal(feedPager(state(), { page: '3' }).older, null);
});

test('the links of a page other than the first keep the page, except a filter link', () => {
  const query = { page: '3', kind: 'alert' };
  assert.equal(eventHref(query, 'e4'), '?page=3&kind=alert&event=e4');
  assert.equal(closeHref({ ...query, event: 'e4' }), '?page=3&kind=alert');
  const filters = feedFilters(state(), { page: '3', event: 'e4' });
  assert.deepEqual(filters.map((filter) => filter.href), ['?', '?kind=deploy', '?kind=alert', '?kind=note']);
});

test('the panel shows the pager only with more than one page', () => {
  assert.match(renderActivity(state(), { page: '2' }), /data-action="newer"[\s\S]*data-action="older"|data-action="older"[\s\S]*data-action="newer"/);
  const small = createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: events().slice(0, 5) } });
  assert.doesNotMatch(renderActivity(small, {}), /data-part="pager"/);
});
