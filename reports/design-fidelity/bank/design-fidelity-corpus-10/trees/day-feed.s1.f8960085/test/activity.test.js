/** The tests of the activity panel. They check what the functions of the panel return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays, feedFilters, feedStatus, renderActivity } from '../src/dashboard/activity.js';
import { renderDashboard } from '../src/dashboard/page.js';
import { createState } from '../src/store/state.js';

/** Four events of three days, in stored order. */
const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'note', at: '2026-05-04T15:30:00Z', actor: 'Ines Costa', title: 'Runbook updated' },
  { id: 'e3', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
  { id: 'e4', kind: 'deploy', at: '2026-05-06T11:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1' },
];

/** Returns a state at noon of the last of the three days, with some events. */
function stateWith(events, status = 'ready') {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status, events } });
}

test('feedDays gives one entry for each day, with the newest day first', () => {
  const days = feedDays(stateWith(EVENTS), {});
  assert.deepEqual(days.map((entry) => entry.day), ['2026-05-06', '2026-05-05', '2026-05-04']);
  assert.deepEqual(days.map((entry) => entry.ids), [['e4'], ['e3'], ['e2', 'e1']]);
});

test('feedDays gives each day a title', () => {
  const days = feedDays(stateWith(EVENTS), {});
  assert.deepEqual(days.map((entry) => entry.title), ['Today', 'Yesterday', 'Mon 4 May']);
});

test('feedDays keeps only the events of the kind of the query', () => {
  const days = feedDays(stateWith(EVENTS), { kind: 'deploy' });
  assert.deepEqual(days.map((entry) => entry.ids), [['e4'], ['e1']]);
});

test('feedFilters lists the four filters with the count of each one', () => {
  const filters = feedFilters(stateWith(EVENTS), {}).map(({ id, label, count, selected }) => ({ id, label, count, selected }));
  assert.deepEqual(filters, [
    { id: 'all', label: 'All', count: '4', selected: true },
    { id: 'deploy', label: 'Deploys', count: '2', selected: false },
    { id: 'alert', label: 'Alerts', count: '1', selected: false },
    { id: 'note', label: 'Notes', count: '1', selected: false },
  ]);
});

test('feedFilters selects the filter of the query', () => {
  const selected = feedFilters(stateWith(EVENTS), { kind: 'note' }).filter((filter) => filter.selected);
  assert.deepEqual(selected.map((filter) => filter.id), ['note']);
});

test('feedStatus tells a feed that loads, a feed with no event and a feed with events', () => {
  assert.equal(feedStatus(stateWith([], 'loading'), {}), 'loading');
  assert.equal(feedStatus(stateWith([]), {}), 'empty');
  assert.equal(feedStatus(stateWith(EVENTS), {}), 'ready');
});

test('renderActivity shows the title, the actor and the time of each event', () => {
  const html = renderActivity(stateWith(EVENTS), {});
  for (const text of ['Deployed search 1.4.1', 'Queue depth is high', 'Runbook updated', 'Ines Costa', '15:30']) {
    assert.ok(html.includes(text), `the panel does not show ${text}`);
  }
});

test('renderDashboard shows the events of the state', () => {
  assert.ok(renderDashboard(stateWith(EVENTS), {}).includes('Deployed search 1.4.0'));
});

test('feedDays keeps only the events of the actor of the query', () => {
  const days = feedDays(stateWith(EVENTS), { actor: 'Lee Park' });
  assert.deepEqual(days.map((entry) => entry.ids), [['e4'], ['e1']]);
});

test('feedDays applies the actor and the kind together', () => {
  assert.deepEqual(feedDays(stateWith(EVENTS), { kind: 'deploy', actor: 'Lee Park' }).map((entry) => entry.ids), [['e4'], ['e1']]);
  assert.deepEqual(feedDays(stateWith(EVENTS), { kind: 'alert', actor: 'Lee Park' }), []);
  assert.deepEqual(feedDays(stateWith(EVENTS), { kind: 'alert', actor: 'Pager' }).map((entry) => entry.ids), [['e3']]);
});

test('feedStatus gives no-match for an actor with no event', () => {
  assert.equal(feedStatus(stateWith(EVENTS), { actor: 'Nobody' }), 'no-match');
  assert.equal(feedStatus(stateWith(EVENTS), { kind: 'alert', actor: 'Lee Park' }), 'no-match');
  assert.ok(renderActivity(stateWith(EVENTS), { actor: 'Nobody' }).includes('data-state="no-match"'));
});

test('feedFilters keep the actor in each link and keep the counts', () => {
  const filters = feedFilters(stateWith(EVENTS), { kind: 'deploy', actor: 'Mira Okafor' });
  assert.deepEqual(filters.map((filter) => filter.href), [
    '?actor=Mira%20Okafor',
    '?kind=deploy&actor=Mira%20Okafor',
    '?kind=alert&actor=Mira%20Okafor',
    '?kind=note&actor=Mira%20Okafor',
  ]);
  assert.deepEqual(filters.map((filter) => filter.count), ['4', '2', '1', '1']);
});
