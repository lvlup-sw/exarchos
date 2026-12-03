/** Q08: openEvent returns null for a stored event that the active filter hides. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedDays } from '../src/dashboard/activity.js';
import { openEvent } from '../src/dashboard/event-detail.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-06T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1', detail: 'Repairs the ranking of exact matches.', services: ['search', 'api-gateway'] },
  { id: 'e2', kind: 'note', at: '2026-05-06T10:30:00Z', actor: 'Ines Costa', title: 'Runbook updated', detail: 'The restart steps are new.', services: ['search'] },
];

function state() {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS.map((event) => ({ ...event, services: [...event.services] })) } });
}

test('openEvent returns null for a stored event that the active filter hides', () => {
  const query = { kind: 'note', event: 'e1' };
  const shown = feedDays(state(), query).flatMap((day) => day.ids);
  assert.deepEqual(shown, ['e2'], 'condition: the note filter hides the stored deploy event e1');
  assert.equal(openEvent(state(), { event: 'e1' })?.id, 'e1', 'condition: the store holds e1 and with no filter it opens');
  assert.equal(openEvent(state(), query), null, 'a hidden event: openEvent must return null, not the event and not undefined');
});

test('openEvent still returns an event that the active filter shows', () => {
  const found = openEvent(state(), { kind: 'note', event: 'e2' });
  assert.equal(found?.id, 'e2', 'a shown event under a filter keeps opening');
});
