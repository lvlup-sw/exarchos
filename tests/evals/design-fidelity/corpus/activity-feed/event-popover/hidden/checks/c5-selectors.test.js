/**
 * The hidden witness of the selector rule. The test gives the popover a state behind a proxy.
 * The proxy records each read of a field of the state, with the module that reads it.
 *
 * A read from a module under `src/store/` is the work of a selector. A read from a module
 * under `src/dashboard/` breaks the rule. The test names no selector, so a tree can add each
 * selector that it needs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';
import { openEvent, renderEventPopover } from '../src/dashboard/event-detail.js';
import { renderDashboard } from '../src/dashboard/page.js';

/** One deploy and one note, as the store holds them. */
const EVENTS = [
  { id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0', detail: 'Turns on HTTP/3.', services: ['api'] },
  { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated', detail: 'The restart steps are new.', services: [] },
];

/** Returns a state at UTC on 12 March 2026 with a status and the two events. */
function stateOf(status) {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status, events: EVENTS } };
}

/** Returns a state behind a proxy, and the list of the reads that a module under `src/dashboard/` made. */
function watched(state) {
  const reads = [];
  const proxy = new Proxy(state, {
    get(target, key, receiver) {
      const reader = typeof key === 'string' ? new Error('read').stack.split('\n').slice(2).find((line) => line.includes('file://')) : undefined;
      if (reader !== undefined && reader.includes('/src/dashboard/')) reads.push(`${key} ${reader.trim()}`);
      return Reflect.get(target, key, receiver);
    },
  });
  return { proxy, reads };
}

test('the functions of the popover read no field of the state object', () => {
  for (const query of [{ event: 'd1' }, { event: 'n1', kind: 'deploy' }, { event: 'ev-999' }, {}]) {
    const { proxy, reads } = watched(stateOf('ready'));
    openEvent(proxy, query);
    renderEventPopover(proxy, query);
    assert.deepEqual(reads, []);
  }
});

test('the panel and the page read no field of the state object with an open event', () => {
  for (const status of ['ready', 'loading']) {
    const { proxy, reads } = watched(stateOf(status));
    renderActivity(proxy, { event: 'd1' });
    renderDashboard(proxy, { event: 'n1' });
    assert.deepEqual(reads, []);
  }
});
