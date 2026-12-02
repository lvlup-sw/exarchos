/**
 * The hidden witness of the selectors that exist. Each one keeps its result, because the
 * report export calls them. The visible suite reads two of them only.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { selectKinds, selectNow, selectRange, selectRecent, selectServices, selectWorkspace } from '../src/store/selectors.js';

/** Returns an event with an id and a number that sets its hour. */
function eventOf(index) {
  return { id: `e${index}`, kind: index % 2 === 0 ? 'deploy' : 'note', at: `2026-03-11T0${index}:00:00Z`, actor: 'Ana Lima', title: `Event ${index}` };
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

test('selectRecent returns the last five events in stored order with four fields', () => {
  assert.deepEqual(selectRecent(stateWith(7)), [
    { id: 'e3', kind: 'note', at: '2026-03-11T03:00:00Z', title: 'Event 3' },
    { id: 'e4', kind: 'deploy', at: '2026-03-11T04:00:00Z', title: 'Event 4' },
    { id: 'e5', kind: 'note', at: '2026-03-11T05:00:00Z', title: 'Event 5' },
    { id: 'e6', kind: 'deploy', at: '2026-03-11T06:00:00Z', title: 'Event 6' },
    { id: 'e7', kind: 'note', at: '2026-03-11T07:00:00Z', title: 'Event 7' },
  ]);
});

test('selectRecent returns each event of a store with fewer than five', () => {
  assert.deepEqual(selectRecent(stateWith(2)).map((event) => event.id), ['e1', 'e2']);
  assert.deepEqual(selectRecent(stateWith(0)), []);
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
