/** The tests of the paging of the activity panel. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, renderActivity } from '../src/dashboard/activity.js';
import { createState } from '../src/store/state.js';

/** Returns 45 events, one each minute, with the kind of every third one a note. The id number rises with the time. */
function manyEvents() {
  return Array.from({ length: 45 }, (_, index) => ({
    id: `e${index + 1}`,
    kind: index % 3 === 0 ? 'note' : 'deploy',
    at: new Date(Date.UTC(2026, 4, 6, 8, index)).toISOString(),
    actor: 'Lee Park',
    title: `Event ${index + 1}`,
  }));
}

function stateWith(events) {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events } });
}

function ids(state, query) {
  return feedDays(state, query).flatMap((day) => day.ids);
}

test('the feed shows 20 events a page, newest first', () => {
  const state = stateWith(manyEvents());
  assert.equal(ids(state, {}).length, 20);
  assert.equal(ids(state, {})[0], 'e45');
  assert.equal(ids(state, { page: '2' })[0], 'e25');
  assert.deepEqual(ids(state, { page: '3' }), ['e5', 'e4', 'e3', 'e2', 'e1']);
});

test('a missing or out-of-range page shows the first page', () => {
  const state = stateWith(manyEvents());
  for (const page of [undefined, '0', '4', '-1', 'x', '2.5']) {
    assert.equal(ids(state, { page })[0], 'e45', String(page));
  }
});

test('paging works with a kind filter', () => {
  const state = stateWith(manyEvents());
  assert.equal(ids(state, { kind: 'deploy' }).length, 20);
  assert.equal(ids(state, { kind: 'deploy', page: '2' }).length, 10);
  assert.equal(ids(state, { kind: 'deploy', page: '3' })[0], ids(state, { kind: 'deploy' })[0]);
});

test('the Newer and Older links keep the other parameters and drop the event', () => {
  const state = stateWith(manyEvents());
  const html = renderActivity(state, { kind: 'deploy', page: '2', event: 'e44' });
  assert.match(html, /data-action="newer"/);
  assert.match(html, /href="\?kind=deploy"[^>]*data-action="newer"/);
  assert.equal(/data-action="older"/.test(html), false);
  const middle = renderActivity(state, { page: '2' });
  assert.match(middle, /href="\?"[^>]*data-action="newer"/);
  assert.match(middle, /href="\?page=3"[^>]*data-action="older"/);
});

test('a first page has no Newer link, and a short feed has no links', () => {
  assert.equal(/data-action="newer"/.test(renderActivity(stateWith(manyEvents()), {})), false);
  assert.equal(/dash-activity__pager/.test(renderActivity(stateWith(manyEvents().slice(0, 5)), {})), false);
});

test('the links of a row on page 3 keep the page, and the popover stays open on it', () => {
  const state = stateWith(manyEvents());
  const html = renderActivity(state, { page: '3', event: 'e4' });
  assert.match(html, /data-event="e4"[^>]*data-open="true"/);
  assert.match(html, /href="\?page=3&amp;event=e3"/);
  assert.match(html, /href="\?page=3"[^>]*data-action="close"/);
});

test('a filter link drops the page and the event', () => {
  const html = renderActivity(stateWith(manyEvents()), { range: '7d', page: '2', event: 'e24' });
  assert.match(html, /href="\?range=7d&amp;kind=deploy"/);
});
