/**
 * The hidden witness of the open event. The `event` parameter of the query names it. An id
 * that the store does not hold opens nothing, and nothing opens while the store loads.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { openEvent, renderEventPopover } from '../src/dashboard/event-detail.js';

/** One deploy and one note, as the store holds them. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0', detail: 'Turns on HTTP/3.', services: ['api'] },
  { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated', detail: 'The restart steps are new.', services: [] },
];

/** Returns a state at UTC on 12 March 2026 with a status and the two events. */
function stateOf(status) {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status, events: EVENTS } };
}

test('openEvent returns the event of the query as the store holds it', () => {
  assert.deepEqual(openEvent(stateOf('ready'), { event: 'n1' }), EVENTS[1]);
  assert.deepEqual(openEvent(stateOf('ready'), { event: 'd1', range: '7d' }), EVENTS[0]);
});

test('a query with no event opens nothing', () => {
  assert.equal(openEvent(stateOf('ready'), {}), null);
});

test('an id that the store does not hold opens nothing', () => {
  for (const event of ['ev-999', '', 'D1', 'toString']) {
    assert.equal(openEvent(stateOf('ready'), { event }), null, `event=${event}`);
  }
});

test('nothing opens while the store loads', () => {
  assert.equal(openEvent(stateOf('loading'), { event: 'n1' }), null);
});

test('the popover of an open event shows the title of that event', () => {
  const html = renderEventPopover(stateOf('ready'), { event: 'n1' });
  assert.ok(html.includes('Runbook updated'));
  assert.ok(!html.includes('Deployed api 1.0'));
});
