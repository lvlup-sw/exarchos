import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters } from '../src/dashboard/activity.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'note', at: '2026-05-04T15:30:00Z', actor: 'Ines Costa', title: 'Runbook updated' },
  { id: 'e3', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
  { id: 'e4', kind: 'deploy', at: '2026-05-06T11:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1' },
];

const state = createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });
const query = { kind: 'deploys' };

test('an unknown kind is not one of the three kinds (condition holds)', () => {
  assert.ok(!['deploy', 'alert', 'note'].includes(query.kind), 'kind=deploys must be an unknown kind');
});

test('Q12: feedDays returns each event of the store for an unknown kind', () => {
  const ids = feedDays(state, query).flatMap((entry) => entry.ids);
  assert.deepEqual([...ids].sort(), ['e1', 'e2', 'e3', 'e4'], 'an unknown kind must show every event of the store');
});

test('Q12: feedDays for an unknown kind gives the same days as the query with no kind', () => {
  assert.deepEqual(feedDays(state, query), feedDays(state, {}), 'an unknown kind must give the feed of the All filter');
});

test('Q12: All is the only selected filter for an unknown kind', () => {
  const selected = feedFilters(state, query).filter((filter) => filter.selected).map((filter) => filter.id);
  assert.deepEqual(selected, ['all'], 'All must be the selected filter for an unknown kind');
});
