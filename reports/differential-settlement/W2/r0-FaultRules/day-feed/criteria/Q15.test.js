import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedStatus } from '../src/dashboard/activity.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'note', at: '2026-05-04T15:30:00Z', actor: 'Ines Costa', title: 'Runbook updated' },
  { id: 'e3', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
];

test('feedStatus returns loading for a loading store that holds events', () => {
  const state = createState({
    now: '2026-05-06T12:00:00Z',
    activity: { status: 'loading', events: EVENTS },
  });
  assert.equal(state.activity.status, 'loading', 'condition: the store is loading');
  assert.equal(state.activity.events.length, 3, 'condition: the store holds events');
  assert.equal(feedStatus(state, {}), 'loading', 'a loading store with events must give loading, not ready');
});
