/** The tests of the decisions of the design review for the event popover. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters, renderActivity } from '../src/dashboard/activity.js';
import { closeHref, eventHref, openEvent, renderEventPopover, serviceSummary, shortDetail } from '../src/dashboard/event-detail.js';
import { renderPreview } from '../src/preview.js';
import { FIXTURES } from '../src/store/fixtures.js';

/** Returns the number of times that a pattern is in a text. */
function count(text, pattern) {
  return (text.match(pattern) ?? []).length;
}

test('openEvent returns the event as the store holds it', () => {
  const state = FIXTURES.demo();
  assert.equal(openEvent(state, { event: 'ev-104' }), state.activity.events[3]);
});

test('openEvent opens nothing for an unknown id, a hidden event and a store that loads', () => {
  const loading = { ...FIXTURES.demo(), activity: { ...FIXTURES.demo().activity, status: 'loading' } };
  assert.equal(openEvent(FIXTURES.demo(), { event: 'ev-999' }), null);
  assert.equal(openEvent(FIXTURES.demo(), { kind: 'alert', event: 'ev-104' }), null);
  assert.equal(openEvent(loading, { event: 'ev-104' }), null);
  assert.equal(openEvent(FIXTURES.demo(), { kind: 'deploy', event: 'ev-104' }).id, 'ev-104');
  assert.equal(openEvent(FIXTURES.demo(), { kind: 'unknown', event: 'ev-104' }).id, 'ev-104');
});

test('eventHref keeps each other parameter in its order and puts the event last', () => {
  assert.equal(eventHref({ range: '7d', kind: 'deploy' }, 'ev-104'), '?range=7d&kind=deploy&event=ev-104');
  assert.equal(eventHref({ event: 'ev-101', range: '7d' }, 'ev-104'), '?range=7d&event=ev-104');
});

test('closeHref is the query with no event', () => {
  assert.equal(closeHref({ range: '7d', event: 'ev-104', kind: 'deploy' }), '?range=7d&kind=deploy');
  assert.equal(closeHref({}), '?');
});

test('feedFilters gives links with no event and with the kind last', () => {
  const hrefs = feedFilters(FIXTURES.demo(), { kind: 'note', event: 'ev-104', range: '7d' }).map((filter) => filter.href);
  assert.deepEqual(hrefs, ['?range=7d', '?range=7d&kind=deploy', '?range=7d&kind=alert', '?range=7d&kind=note']);
});

test('serviceSummary lists three names at most and counts the others', () => {
  assert.equal(serviceSummary(['a', 'b', 'c']), 'a, b, c');
  assert.equal(serviceSummary(['a', 'b', 'c', 'd', 'e']), 'a, b, c +2 more');
  assert.equal(serviceSummary([]), 'None');
  assert.equal(serviceSummary(undefined), 'None');
});

test('shortDetail cuts a text of more than 140 characters and names a missing text', () => {
  assert.equal(shortDetail(`  ${'a'.repeat(140)}\n`), 'a'.repeat(140));
  assert.equal(shortDetail('a'.repeat(141)), `${'a'.repeat(139)}…`);
  assert.equal(shortDetail('   '), 'No details.');
  assert.equal(shortDetail(undefined), 'No details.');
});

test('renderEventPopover matches the frame of the mockup for the demo workspace', () => {
  const html = renderEventPopover(FIXTURES.demo(), { event: 'ev-104' });
  assert.deepEqual([...html.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((match) => match[1]), ['When', 'Actor', 'Services', 'Detail']);
  for (const text of ['Wed 11 Mar, 15:20', 'checkout, billing-api, api-gateway +2 more', 'from the config store now, …</dd>']) {
    assert.ok(html.includes(text), `the popover does not show ${text}`);
  }
  assert.match(html, /^<div class="kit-popover"[^>]* data-popover="event">/);
  assert.match(html, /href="\/events\/ev-104" data-action="open-page">Open event page<\/a><a [^>]*href="\?" data-action="close"><svg [^>]*data-icon="close"/);
  assert.doesNotMatch(html, /data-event|<script|<style| style=/);
});

test('renderEventPopover writes each text of the state as text', () => {
  const html = renderEventPopover(FIXTURES.demo(), { event: 'ev-105' });
  assert.ok(html.includes('Reverted the &lt;canary&gt; flag on checkout'));
  assert.ok(html.includes('The &lt;canary&gt; flag sent 5% of the traffic to the new build &amp; two carts broke.'));
  assert.doesNotMatch(html, /<canary>/);
});

test('renderActivity puts one popover at the end of the row of the open event', () => {
  const html = renderActivity(FIXTURES.demo(), { range: '7d', event: 'ev-104' });
  assert.equal(count(html, /data-popover="event"/g), 1);
  assert.equal(count(html, /data-open=/g), 1);
  assert.equal(count(html, /<li [^>]*data-event=/g), 8);
  assert.match(html, /<li class="dash-activity__event" data-event="ev-104" data-kind="deploy" data-open="true">/);
  assert.match(html, /data-part="title" href="\?range=7d&amp;event=ev-106"/);
  assert.ok(html.includes(`${renderEventPopover(FIXTURES.demo(), { range: '7d', event: 'ev-104' })}</li>`));
});

test('renderActivity and renderPreview show no popover when no event is open', () => {
  for (const html of [renderActivity(FIXTURES.demo(), {}), renderActivity(FIXTURES.demo(), { kind: 'alert', event: 'ev-104' }), renderPreview('loading', { event: 'ev-104' })]) {
    assert.equal(count(html, /data-popover|data-open/g), 0);
  }
  assert.equal(count(renderPreview('demo', { event: 'ev-104' }), /data-popover="event"/g), 1);
});
