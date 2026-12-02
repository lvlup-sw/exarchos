/** The tests of the decisions of the event popover: what opens, the links, the fields and the markup. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters, renderActivity } from '../src/dashboard/activity.js';
import { closeHref, eventHref, openEvent, renderEventPopover, serviceSummary, shortDetail } from '../src/dashboard/event-detail.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';
import { selectEvents } from '../src/store/selectors.js';
import { createState } from '../src/store/state.js';

/** Returns the number of times that a text is in an HTML text. */
function count(html, text) {
  return html.split(text).length - 1;
}

test('openEvent returns the event as the store holds it', () => {
  const state = FIXTURES.demo();
  assert.equal(openEvent(state, { event: 'ev-104' }), selectEvents(state)[3]);
});

test('openEvent opens nothing for an unknown id, a hidden event or a store that loads', () => {
  const state = FIXTURES.demo();
  assert.equal(openEvent(state, { event: 'ev-999' }), null);
  assert.equal(openEvent(state, { kind: 'alert', event: 'ev-104' }), null);
  assert.equal(openEvent(state, { kind: 'deploy', event: 'ev-104' }).id, 'ev-104');
  assert.equal(openEvent(state, { kind: 'unknown', event: 'ev-104' }).id, 'ev-104');
  const events = selectEvents(state);
  assert.equal(openEvent(createState({ activity: { status: 'loading', events } }), { event: 'ev-104' }), null);
});

test('serviceSummary lists three names, counts the others and names an empty list', () => {
  assert.equal(serviceSummary(['a', 'b', 'c']), 'a, b, c');
  assert.equal(serviceSummary(['a', 'b', 'c', 'd']), 'a, b, c +1 more');
  assert.equal(serviceSummary(['checkout', 'billing-api', 'api-gateway', 'db-2', 'search']), 'checkout, billing-api, api-gateway +2 more');
  assert.equal(serviceSummary([]), 'None');
  assert.equal(serviceSummary(undefined), 'None');
});

test('shortDetail trims a text, cuts a long text and names a missing text', () => {
  assert.equal(shortDetail('  Short.  '), 'Short.');
  assert.equal(shortDetail('a'.repeat(140)), 'a'.repeat(140));
  assert.equal(shortDetail(`  ${'a'.repeat(141)}  `), `${'a'.repeat(139)}…`);
  assert.equal(shortDetail('   '), 'No details.');
  assert.equal(shortDetail(undefined), 'No details.');
});

test('eventHref keeps each other parameter in its order and puts the event last', () => {
  assert.equal(eventHref({ range: '7d', kind: 'deploy' }, 'ev-104'), '?range=7d&kind=deploy&event=ev-104');
  assert.equal(eventHref({ event: 'ev-101', range: '7d' }, 'ev-104'), '?range=7d&event=ev-104');
});

test('closeHref is the query with no event', () => {
  assert.equal(closeHref({ range: '7d', event: 'ev-104', kind: 'deploy' }), '?range=7d&kind=deploy');
  assert.equal(closeHref({}), '?');
});

test('a filter link does not hold the event and keeps kind last', () => {
  const hrefs = feedFilters(FIXTURES.demo(), { event: 'ev-104', range: '7d', kind: 'note' }).map((filter) => filter.href);
  assert.deepEqual(hrefs, ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
});

test('renderEventPopover shows the four fields of the demo event at the workspace offset', () => {
  const html = renderEventPopover(FIXTURES.demo(), { event: 'ev-104' });
  assert.deepEqual([...html.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((match) => match[1]), ['When', 'Actor', 'Services', 'Detail']);
  assert.match(html, /<time [^>]*>Wed 11 Mar, 15:20<\/time>/);
  assert.match(html, /checkout, billing-api, api-gateway \+2 more/);
  assert.match(html, /from the config store now, …<\/dd>/);
  assert.match(html, /data-popover="event"/);
  assert.match(html, /href="\/events\/ev-104" data-action="open-page"/);
  assert.match(html, /href="\?" data-action="close"><svg [^>]*data-icon="close"/);
  assert.doesNotMatch(html, /data-event/);
});

test('renderEventPopover writes the text of the state as text', () => {
  const html = renderEventPopover(FIXTURES.demo(), { event: 'ev-105' });
  assert.ok(html.includes('The &lt;canary&gt; flag sent 5% of the traffic to the new build &amp; two carts broke.'));
  assert.ok(html.includes('Reverted the &lt;canary&gt; flag on checkout'));
  assert.ok(!html.includes('<canary>'));
});

test('renderEventPopover names an event with no service and no detail', () => {
  const html = renderEventPopover(FIXTURES.demo(), { event: 'ev-108' });
  assert.match(html, />None<\/dd>/);
  assert.match(html, />No details\.<\/dd>/);
});

test('renderActivity puts one popover at the end of the row of the open event', () => {
  const html = renderActivity(FIXTURES.demo(), { range: '7d', event: 'ev-104' });
  assert.equal(count(html, 'data-popover="event"'), 1);
  assert.equal(count(html, 'data-open='), 1);
  assert.equal(count(html, 'data-event='), 8);
  assert.match(html, /<li [^>]*data-event="ev-104" data-kind="deploy" data-open="true">(?:(?!<\/li>).)*<div class="kit-popover"(?:(?!<\/li>).)*<\/div><\/li>/);
  assert.match(html, /data-part="title" href="\?range=7d&amp;event=ev-105"/);
});

test('renderActivity holds no popover with no open event', () => {
  for (const query of [{}, { event: 'ev-999' }, { kind: 'alert', event: 'ev-104' }]) {
    const html = renderActivity(FIXTURES.demo(), query);
    assert.equal(count(html, 'data-popover'), 0);
    assert.equal(count(html, 'data-open'), 0);
  }
});

test('the preview page holds no style attribute, style element or script element', () => {
  const html = renderPreview('demo', { event: 'ev-104' });
  assert.ok(html.includes('data-popover="event"'));
  assert.doesNotMatch(html, /<style|<script|\sstyle=/);
});
