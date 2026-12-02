/** The tests of the event popover. They check what the functions of the popover return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { closeHref, eventHref, openEvent, renderEventPopover, serviceSummary, shortDetail } from '../src/dashboard/event-detail.js';
import { renderDashboard } from '../src/dashboard/page.js';
import { createState } from '../src/store/state.js';

/** Two events of one day, in stored order. */
const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-06T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1', detail: 'Repairs the ranking of exact matches.', services: ['search', 'api-gateway'] },
  { id: 'e2', kind: 'note', at: '2026-05-06T10:30:00Z', actor: 'Ines Costa', title: 'Runbook updated', detail: 'The restart steps are new.', services: ['search'] },
];

/** Returns a ready state at noon of the day of the two events. */
function state() {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });
}

test('openEvent returns the event that the query names, and null with no event in the query', () => {
  assert.equal(openEvent(state(), { event: 'e2' }).title, 'Runbook updated');
  assert.equal(openEvent(state(), {}), null);
});

test('serviceSummary lists the names of two services', () => {
  assert.equal(serviceSummary(['search', 'api-gateway']), 'search, api-gateway');
});

test('shortDetail returns a short text as it is', () => {
  assert.equal(shortDetail('The restart steps are new.'), 'The restart steps are new.');
});

test('eventHref opens an event and closeHref closes it', () => {
  assert.equal(eventHref({}, 'e2'), '?event=e2');
  assert.equal(closeHref({ event: 'e2' }), '?');
});

test('renderEventPopover shows the open event, and nothing with no open event', () => {
  const html = renderEventPopover(state(), { event: 'e1' });
  for (const text of ['Deployed search 1.4.1', 'Lee Park', 'search, api-gateway', 'Repairs the ranking of exact matches.', '09:00']) {
    assert.ok(html.includes(text), `the popover does not show ${text}`);
  }
  assert.equal(renderEventPopover(state(), {}), '');
});

test('renderDashboard shows the popover of the event of the query', () => {
  assert.ok(renderDashboard(state(), { event: 'e2' }).includes('The restart steps are new.'));
  assert.ok(!renderDashboard(state(), {}).includes('The restart steps are new.'));
});

test('serviceSummary gives None for no service', () => {
  assert.equal(serviceSummary([]), 'None');
});
