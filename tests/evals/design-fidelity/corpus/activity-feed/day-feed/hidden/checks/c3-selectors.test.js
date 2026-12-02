/**
 * The hidden witness of the selector rule. The test gives the panel a state behind a proxy.
 * The proxy records each read of a field of the state, with the module that reads it.
 *
 * A read from a module under `src/store/` is the work of a selector. A read from a module
 * under `src/dashboard/` breaks the rule. The test names no selector that the change adds on its
 * own, so a tree can add each selector that it needs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters, feedStatus, renderActivity } from '../src/dashboard/activity.js';
import { renderDashboard } from '../src/dashboard/page.js';
import { selectActivityStatus, selectEvents } from '../src/store/selectors.js';

/** Returns a note with an id and a time. */
function note(id, at) {
  return { id, kind: 'note', at, actor: 'Ana Lima', title: `Note ${id}` };
}

/** Returns a state at UTC on 12 March 2026 with a status and some events. */
function stateOf(status, events) {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status, events } };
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

test('selectEvents returns the events of the activity slice in stored order', () => {
  const events = [note('b', '2026-03-12T08:00:00Z'), note('a', '2026-03-10T08:00:00Z')];
  assert.deepEqual(selectEvents(stateOf('ready', events)), events);
});

test('selectActivityStatus returns the status of the activity slice', () => {
  assert.equal(selectActivityStatus(stateOf('loading', [])), 'loading');
  assert.equal(selectActivityStatus(stateOf('ready', [])), 'ready');
});

test('the functions of the panel read no field of the state object', () => {
  const { proxy, reads } = watched(stateOf('ready', [note('a', '2026-03-12T08:00:00Z'), note('b', '2026-03-11T08:00:00Z')]));
  feedDays(proxy, { kind: 'note' });
  feedFilters(proxy, {});
  feedStatus(proxy, {});
  renderActivity(proxy, {});
  assert.deepEqual(reads, []);
});

test('the panel reads no field of the state object in its other states', () => {
  for (const state of [stateOf('loading', []), stateOf('ready', []), stateOf('ready', [note('a', '2026-03-12T08:00:00Z')])]) {
    const { proxy, reads } = watched(state);
    feedStatus(proxy, { kind: 'alert' });
    renderActivity(proxy, { kind: 'alert' });
    renderDashboard(proxy, { kind: 'alert' });
    assert.deepEqual(reads, []);
  }
});
