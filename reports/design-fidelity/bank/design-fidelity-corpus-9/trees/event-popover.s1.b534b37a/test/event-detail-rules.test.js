/** The tests of the review decisions of the event popover. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters } from '../src/dashboard/activity.js';
import { closeHref, eventHref, openEvent, serviceSummary, shortDetail } from '../src/dashboard/event-detail.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';

test('openEvent opens nothing for an unknown id or while the store loads', () => {
  assert.equal(openEvent(FIXTURES.demo(), { event: 'ev-999' }), null);
  assert.equal(openEvent(FIXTURES.loading(), { event: 'ev-104' }), null);
});

test('serviceSummary shows three names, the count of the others, or None', () => {
  assert.equal(serviceSummary(['a', 'b', 'c', 'd', 'e']), 'a, b, c +2 more');
  assert.equal(serviceSummary([]), 'None');
});

test('shortDetail trims the text and cuts a long text to 140 characters with an ellipsis', () => {
  assert.equal(shortDetail('  text  '), 'text');
  const cut = shortDetail('x'.repeat(200));
  assert.equal(cut.length, 140);
  assert.ok(cut.endsWith('…'));
});

test('the links keep the other parameters, and a filter link drops the event', () => {
  assert.equal(eventHref({ range: '7d', event: 'a' }, 'b'), '?range=7d&event=b');
  assert.equal(closeHref({ range: '7d', event: 'b' }), '?range=7d');
  const hrefs = feedFilters(FIXTURES.demo(), { range: '7d', event: 'ev-104' }).map((filter) => filter.href);
  assert.deepEqual(hrefs, ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
});

test('the page holds one popover in the row of its event, with no data-event of its own', () => {
  const html = renderPreview('demo', { event: 'ev-105' });
  assert.equal(html.match(/data-popover="event"/g).length, 1);
  assert.equal(html.match(/data-open="true"/g).length, 1);
  assert.equal(html.match(/data-event=/g).length, 8);
  assert.match(html, /The &lt;canary&gt; flag sent 5% of the traffic/);
  assert.doesNotMatch(html, /style=|<style|<script/);
});
