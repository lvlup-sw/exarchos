/** The hidden witness of the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedStatus } from '../src/dashboard/activity.js';

/** One deploy and one note. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0' },
  { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated' },
];

/** Returns a state at UTC with a status and some events. */
function stateOf(status, events) {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status, events } };
}

test('the status is loading while the store loads, with no event and with events', () => {
  assert.equal(feedStatus(stateOf('loading', []), {}), 'loading');
  assert.equal(feedStatus(stateOf('loading', EVENTS), {}), 'loading');
  assert.equal(feedStatus(stateOf('loading', EVENTS), { kind: 'alert' }), 'loading');
});

test('the status is empty when the store holds no event, with a filter and with none', () => {
  assert.equal(feedStatus(stateOf('ready', []), {}), 'empty');
  assert.equal(feedStatus(stateOf('ready', []), { kind: 'alert' }), 'empty');
});

test('the status is no-match when the filter shows no event of a store with events', () => {
  assert.equal(feedStatus(stateOf('ready', EVENTS), { kind: 'alert' }), 'no-match');
});

test('the status is ready when the feed shows an event', () => {
  assert.equal(feedStatus(stateOf('ready', EVENTS), {}), 'ready');
  assert.equal(feedStatus(stateOf('ready', EVENTS), { kind: 'note' }), 'ready');
});
