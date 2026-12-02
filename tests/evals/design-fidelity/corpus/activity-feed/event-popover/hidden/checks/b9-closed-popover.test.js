/**
 * The hidden witness of the popover with no open event: `renderEventPopover` returns an empty text.
 * The tests of a filter and of a store that loads read `openEvent` first. That function has its own witness.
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

test('a query with no event gives an empty text', () => {
  assert.equal(renderEventPopover(stateOf('ready'), {}), '');
  assert.equal(renderEventPopover(stateOf('ready'), { kind: 'note', range: '7d' }), '');
});

test('an id that the store does not hold gives an empty text', () => {
  for (const event of ['ev-999', 'D1']) assert.equal(renderEventPopover(stateOf('ready'), { event }), '', `event=${event}`);
});

test('each query that opens no event gives an empty text', () => {
  const closed = [
    [stateOf('ready'), { kind: 'note', event: 'd1' }],
    [stateOf('loading'), { event: 'n1' }],
    [stateOf('loading'), { event: 'ev-999' }],
  ];
  for (const [state, query] of closed) {
    if (openEvent(state, query) === null) assert.equal(renderEventPopover(state, query), '', JSON.stringify(query));
  }
});
