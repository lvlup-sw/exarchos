/** The hidden witness of the filter rule of the popover. An event that the active filter hides opens nothing. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';
import { openEvent } from '../src/dashboard/event-detail.js';

/** One deploy and one note, as the store holds them. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0', detail: 'Turns on HTTP/3.', services: ['api'] },
  { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated', detail: 'The restart steps are new.', services: [] },
];

/** Returns a ready state at UTC on 12 March 2026 with the two events. */
function state() {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events: EVENTS } };
}

test('an event that the active filter hides opens nothing', () => {
  assert.equal(openEvent(state(), { kind: 'note', event: 'd1' }), null);
  assert.equal(openEvent(state(), { kind: 'alert', event: 'n1' }), null);
  assert.ok(!renderActivity(state(), { kind: 'note', event: 'd1' }).includes('Turns on HTTP/3.'));
});

test('an event that the active filter shows opens', () => {
  assert.deepEqual(openEvent(state(), { kind: 'deploy', event: 'd1' }), EVENTS[0]);
});

test('an unknown kind is the filter All, so each event opens', () => {
  assert.deepEqual(openEvent(state(), { kind: 'deploys', event: 'n1' }), EVENTS[1]);
  assert.deepEqual(openEvent(state(), { kind: 'deploys', event: 'd1' }), EVENTS[0]);
});
