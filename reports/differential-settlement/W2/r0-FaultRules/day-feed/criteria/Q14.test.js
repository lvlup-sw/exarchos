/** Q14: a filter with a count of 150 shows the text 99+. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters, renderActivity } from '../src/dashboard/activity.js';
import { createState } from '../src/store/state.js';

const EVENTS = Array.from({ length: 150 }, (_, index) => ({
  id: `e${index + 1}`,
  kind: 'deploy',
  at: `2026-05-06T${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}:00Z`,
  actor: 'Lee Park',
  title: `Deployed search 1.4.${index}`,
}));

const state = createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });

test('Q14 condition: the store holds exactly 150 events of the kind deploy', () => {
  assert.equal(state.activity.events.length, 150, 'the condition of Q14 is 150 events');
  assert.ok(state.activity.events.every((event) => event.kind === 'deploy'), 'all events are deploys');
});

test('Q14 feedFilters gives the count text 99+ for a count of 150', () => {
  const filters = feedFilters(state, {});
  const byId = Object.fromEntries(filters.map((filter) => [filter.id, filter]));
  assert.equal(byId.deploy.count, '99+', 'the Deploys filter with 150 events shows 99+');
  assert.equal(byId.all.count, '99+', 'the All filter with 150 events shows 99+');
  assert.equal(byId.alert.count, '0', 'a count under the limit stays as its number');
});

test('Q14 the rendered chip of the filter shows 99+ and not 150', () => {
  const html = renderActivity(state, {});
  for (const id of ['all', 'deploy']) {
    const match = html.match(new RegExp(`<a\\b[^>]*data-filter="${id}"[^>]*>([\\s\\S]*?)</a>`));
    assert.ok(match, `the chip of the filter ${id} exists`);
    const text = match[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    assert.ok(text.endsWith('99+'), `the chip ${id} shows 99+ for a count of 150, got "${text}"`);
    assert.ok(!text.includes('150'), `the chip ${id} does not show 150`);
  }
});
