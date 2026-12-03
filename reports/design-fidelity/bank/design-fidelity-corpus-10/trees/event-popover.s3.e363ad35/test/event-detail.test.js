/** The tests of the decisions of the design review for the event popover. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters, renderActivity } from '../src/dashboard/activity.js';
import { closeHref, eventHref, openEvent, renderEventPopover, serviceSummary, shortDetail } from '../src/dashboard/event-detail.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';
import { selectEvents } from '../src/store/selectors.js';

/** Returns the number of times that a text is in an HTML text. */
function count(html, text) {
  return html.split(text).length - 1;
}

test('openEvent returns the stored event, and null for an unknown id, a hidden event and a store that loads', () => {
  const state = FIXTURES.demo();
  assert.equal(openEvent(state, { event: 'ev-104' }), selectEvents(state)[3]);
  assert.equal(openEvent(state, { kind: 'deploy', event: 'ev-104' }), selectEvents(state)[3]);
  assert.equal(openEvent(state, { kind: 'unknown', event: 'ev-104' }), selectEvents(state)[3]);
  assert.equal(openEvent(state, { event: 'ev-999' }), null);
  assert.equal(openEvent(state, { kind: 'note', event: 'ev-104' }), null);
  assert.equal(openEvent({ ...state, activity: { ...state.activity, status: 'loading' } }, { event: 'ev-104' }), null);
});

test('serviceSummary lists three names, then the number of the others', () => {
  assert.equal(serviceSummary([]), 'None');
  assert.equal(serviceSummary(['a', 'b', 'c']), 'a, b, c');
  assert.equal(serviceSummary(['a', 'b', 'c', 'd']), 'a, b, c +1 more');
  assert.equal(serviceSummary(['checkout', 'billing-api', 'api-gateway', 'db-2', 'search']), 'checkout, billing-api, api-gateway +2 more');
});

test('shortDetail cuts a long text at 140 characters and names a missing text', () => {
  assert.equal(shortDetail(`  ${'x'.repeat(140)}\n`), 'x'.repeat(140));
  assert.equal(shortDetail('x'.repeat(141)), `${'x'.repeat(139)}…`);
  assert.equal(shortDetail('   '), 'No details.');
  assert.equal(shortDetail(undefined), 'No details.');
});

test('eventHref and closeHref keep each other parameter of the query in its order', () => {
  assert.equal(eventHref({ range: '7d', kind: 'deploy' }, 'ev-104'), '?range=7d&kind=deploy&event=ev-104');
  assert.equal(eventHref({ event: 'ev-101', range: '7d' }, 'ev-104'), '?range=7d&event=ev-104');
  assert.equal(closeHref({ range: '7d', event: 'ev-104', kind: 'deploy' }), '?range=7d&kind=deploy');
  assert.equal(closeHref({}), '?');
});

test('feedFilters gives links with no event, and with the kind last', () => {
  const hrefs = feedFilters(FIXTURES.demo(), { event: 'ev-104', kind: 'note', range: '7d' }).map((filter) => filter.href);
  assert.deepEqual(hrefs, ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
});

test('renderEventPopover shows the four fields in order and the two buttons', () => {
  const html = renderEventPopover(FIXTURES.demo(), { range: '7d', event: 'ev-104' });
  assert.match(html, /^<div class="kit-popover" role="dialog"[^>]* data-popover="event">/);
  assert.deepEqual([...html.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((match) => match[1]), ['When', 'Actor', 'Services', 'Detail']);
  assert.match(html, />Wed 11 Mar, 15:20<\/time>/);
  assert.match(html, /store now, …<\/dd>/);
  assert.match(html, /href="\/events\/ev-104" data-action="open-page">Open event page<\/a>/);
  assert.match(html, /href="\?range=7d" data-action="close"><svg[^>]* data-icon="close"[^>]*>.*<\/svg>Close<\/a>/);
  assert.ok(html.indexOf('data-action="open-page"') < html.indexOf('data-action="close"'));
  assert.ok(!html.includes('data-event'));
});

test('renderEventPopover writes each text of the state as text', () => {
  const html = renderEventPopover(FIXTURES.demo(), { event: 'ev-105' });
  assert.ok(html.includes('Reverted the &lt;canary&gt; flag on checkout'));
  assert.ok(html.includes('The &lt;canary&gt; flag sent 5% of the traffic to the new build &amp; two carts broke.'));
  assert.ok(!html.includes('<canary>'));
});

test('renderActivity puts the one popover at the end of the row of its event', () => {
  const html = renderActivity(FIXTURES.demo(), { kind: 'deploy', event: 'ev-104' });
  assert.equal(count(html, 'data-popover="event"'), 1);
  assert.equal(count(html, 'data-open='), 1);
  const row = html.slice(html.indexOf('<li class="dash-activity__event" data-event="ev-104"'));
  assert.match(row, /^<li class="dash-activity__event" data-event="ev-104" data-kind="deploy" data-open="true">/);
  assert.ok(row.slice(0, row.indexOf('</li>')).endsWith('</div></div>'));
  assert.ok(row.indexOf('data-popover="event"') < row.indexOf('</li>'));
  assert.ok(html.includes('data-part="title" href="?kind=deploy&amp;event=ev-107"'));
});

test('renderPreview shows no popover for a hidden event, an unknown event or a store that loads', () => {
  for (const [name, query] of [['demo', {}], ['demo', { kind: 'alert', event: 'ev-104' }], ['demo', { event: 'ev-999' }], ['loading', { event: 'ev-104' }]]) {
    const html = renderPreview(name, query);
    assert.equal(count(html, 'data-popover'), 0);
    assert.equal(count(html, 'data-open'), 0);
  }
  const page = renderPreview('demo', { event: 'ev-104' });
  assert.equal(count(page, 'data-popover="event"'), 1);
  assert.doesNotMatch(page, /<style|\sstyle=|<script/);
});
