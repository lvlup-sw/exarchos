/** The hidden witness of `renderActivity`: it returns the panel itself, which is one card with the hook of the panel. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';

/** Returns a state at UTC with a status and some events. */
function stateOf(status, events) {
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status, events } };
}

/** One note of the day of the state. */
const NOTE = { id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor: 'Ana Lima', title: 'Runbook updated' };

test('renderActivity returns one element, which carries the hook of the panel', () => {
  for (const state of [stateOf('ready', [NOTE]), stateOf('ready', []), stateOf('loading', [])]) {
    const html = renderActivity(state, {}).trim();
    assert.match(html, /^<section\b[^>]*\bdata-panel="activity"/);
    assert.match(html, /<\/section>$/);
    assert.equal(html.split('data-panel="activity"').length - 1, 1);
  }
});

test('the panel that renderActivity returns holds the title Activity and the events', () => {
  const html = renderActivity(stateOf('ready', [NOTE]), {});
  assert.match(html, /<h2\b[^>]*>Activity<\/h2>/);
  assert.ok(html.includes('Runbook updated'));
});
