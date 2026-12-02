/**
 * The hidden witness of the selectors that exist. Each one keeps its result, because the
 * report export calls them. The visible suite reads two of them only.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectRange, selectRecent, selectServices, selectWorkspace } from '../src/store/selectors.js';

/** Returns an event with an id and a number that sets its hour. */
function eventOf(index) {
  return { id: `e${index}`, kind: index % 2 === 0 ? 'deploy' : 'note', at: `2026-03-11T0${index}:00:00Z`, actor: 'Ana Lima', title: `Event ${index}`, detail: `Detail ${index}`, services: ['search'] };
}

/** Returns a state with a number of events and one service. */
function stateWith(count) {
  return {
    now: '2026-03-12T09:30:00Z',
    workspace: { name: 'Harbor', utcOffsetMinutes: 120, plan: 'team' },
    services: [{ id: 'search', name: 'search', status: 'healthy', uptime: { '24h': '100%', '7d': '99.9%' }, owner: 'core' }],
    activity: { status: 'ready', events: Array.from({ length: count }, (_, index) => eventOf(index + 1)) },
  };
}

test('selectEvents returns the events of the store as the store holds them', () => {
  const state = stateWith(3);
  assert.deepEqual(selectEvents(state), [eventOf(1), eventOf(2), eventOf(3)]);
  assert.equal(selectActivityStatus(state), 'ready');
});

test('selectRecent returns the last five events in stored order with four fields', () => {
  assert.deepEqual(selectRecent(stateWith(6)), [2, 3, 4, 5, 6].map((index) => ({ id: `e${index}`, kind: index % 2 === 0 ? 'deploy' : 'note', at: `2026-03-11T0${index}:00:00Z`, title: `Event ${index}` })));
});

test('each other selector keeps its result', () => {
  const state = stateWith(1);
  assert.deepEqual(selectWorkspace(state), { name: 'Harbor', utcOffsetMinutes: 120 });
  assert.equal(selectNow(state), '2026-03-12T09:30:00Z');
  assert.deepEqual(selectKinds(state), [
    { id: 'deploy', label: 'Deploys' },
    { id: 'alert', label: 'Alerts' },
    { id: 'note', label: 'Notes' },
  ]);
  assert.equal(selectRange({ range: '7d' }), '7d');
  assert.equal(selectRange({ range: '30d' }), '24h');
  assert.deepEqual(selectServices(state, '7d'), [{ id: 'search', name: 'search', status: 'healthy', uptime: '99.9%' }]);
});
