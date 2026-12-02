/**
 * The hidden witness of the links of the popover. The title link and the Close link keep
 * each other parameter of the query. The visible suite has a query with no other parameter.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { closeHref, eventHref } from '../src/dashboard/event-detail.js';

test('the title link keeps each other parameter in its order and puts the event last', () => {
  assert.equal(eventHref({ range: '7d', kind: 'deploy' }, 'ev-104'), '?range=7d&kind=deploy&event=ev-104');
  assert.equal(eventHref({ kind: 'deploy', range: '7d' }, 'ev-104'), '?kind=deploy&range=7d&event=ev-104');
});

test('the title link replaces the event of the query', () => {
  assert.equal(eventHref({ event: 'ev-101', range: '7d' }, 'ev-104'), '?range=7d&event=ev-104');
  assert.equal(eventHref({ event: 'ev-104' }, 'ev-104'), '?event=ev-104');
});

test('the Close link is the query with no event', () => {
  assert.equal(closeHref({ range: '7d', event: 'ev-104', kind: 'deploy' }), '?range=7d&kind=deploy');
  assert.equal(closeHref({ kind: 'note', event: 'ev-108' }), '?kind=note');
});

test('the Close link with no other parameter is a question mark', () => {
  assert.equal(closeHref({ event: 'ev-104' }), '?');
  assert.equal(closeHref({}), '?');
});
