/** The hidden witness of a blank detail. A text that is missing or has only white space shows `No details.` */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderEventPopover, shortDetail } from '../src/dashboard/event-detail.js';

test('a missing text shows the fixed text', () => {
  assert.equal(shortDetail(undefined), 'No details.');
  assert.equal(shortDetail(null), 'No details.');
});

test('an empty text and a text of white space show the fixed text', () => {
  assert.equal(shortDetail(''), 'No details.');
  assert.equal(shortDetail('  \n\t '), 'No details.');
});

test('the popover of an event with no detail shows the fixed text', () => {
  const events = [{ id: 'a1', kind: 'alert', at: '2026-03-12T07:00:00Z', actor: 'Pager', title: 'Disk usage is high', services: ['db-2'] }];
  const state = { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events } };
  assert.ok(renderEventPopover(state, { event: 'a1' }).includes('No details.'));
});
