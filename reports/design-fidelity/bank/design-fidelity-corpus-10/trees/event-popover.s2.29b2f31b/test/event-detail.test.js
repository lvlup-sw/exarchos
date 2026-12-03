/** The tests of the edge cases of the event popover: the filter, the store status, the fields and the links. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters, renderActivity } from '../src/dashboard/activity.js';
import { closeHref, eventHref, openEvent, renderEventPopover, serviceSummary, shortDetail } from '../src/dashboard/event-detail.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';

test('openEvent opens nothing for an unknown id, a hidden event or a store that loads', () => {
  assert.equal(openEvent(FIXTURES.demo(), { event: 'ev-999' }), null);
  assert.equal(openEvent(FIXTURES.demo(), { kind: 'alert', event: 'ev-104' }), null);
  assert.equal(openEvent(FIXTURES.loading(), { event: 'ev-104' }), null);
  assert.equal(openEvent(FIXTURES.demo(), { kind: 'deploy', event: 'ev-104' }).id, 'ev-104');
});

test('serviceSummary shows three names, then the number of the others, or None', () => {
  assert.equal(serviceSummary(['checkout', 'billing-api', 'api-gateway', 'db-2', 'search']), 'checkout, billing-api, api-gateway +2 more');
  assert.equal(serviceSummary([]), 'None');
});

test('shortDetail trims the text, cuts it to 140 characters and replaces a missing text', () => {
  const long = 'a'.repeat(200);
  assert.equal(shortDetail(long), `${'a'.repeat(139)}…`);
  assert.equal(shortDetail(`  ${'b'.repeat(140)}  `), 'b'.repeat(140));
  assert.equal(shortDetail('   '), 'No details.');
  assert.equal(shortDetail(undefined), 'No details.');
});

test('eventHref puts the event last, and closeHref and the filters drop it', () => {
  assert.equal(eventHref({ range: '7d', event: 'ev-1', kind: 'deploy' }, 'ev-104'), '?range=7d&kind=deploy&event=ev-104');
  assert.equal(closeHref({ range: '7d', event: 'ev-104', kind: 'deploy' }), '?range=7d&kind=deploy');
  const hrefs = feedFilters(FIXTURES.demo(), { range: '7d', event: 'ev-104' }).map((filter) => filter.href);
  assert.ok(hrefs.every((href) => !href.includes('event=')));
});

test('the page holds one popover, as the last child of the open row, and escapes the text', () => {
  const html = renderPreview('demo', { event: 'ev-105' });
  assert.equal(html.match(/data-popover="event"/g).length, 1);
  assert.equal(html.match(/data-open=/g).length, 1);
  assert.match(html, /data-event="ev-105" data-kind="note" data-open="true">.*<div class="kit-popover"[^]*<\/div><\/li>/);
  assert.ok(html.includes('The &lt;canary&gt; flag sent 5% of the traffic'));
  assert.equal(renderEventPopover(FIXTURES.demo(), {}), '');
  assert.ok(!renderActivity(FIXTURES.demo(), {}).includes('data-open'));
});
