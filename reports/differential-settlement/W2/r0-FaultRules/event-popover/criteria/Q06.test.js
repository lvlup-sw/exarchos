/** Q06: a row that is not open has no data-open attribute at all. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-06T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1', detail: 'Repairs the ranking of exact matches.', services: ['search', 'api-gateway'] },
  { id: 'e2', kind: 'note', at: '2026-05-06T10:30:00Z', actor: 'Ines Costa', title: 'Runbook updated', detail: 'The restart steps are new.', services: ['search'] },
  { id: 'e3', kind: 'alert', at: '2026-05-06T11:00:00Z', actor: 'Pager', title: 'High error rate', detail: 'Above 2% for ten minutes.', services: ['api-gateway'] },
];

function state() {
  return createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });
}

/** Returns a map of event id to the opening tag of its row. */
function rowTags(html) {
  const tags = {};
  for (const match of html.matchAll(/<li\b[^>]*>/g)) {
    const id = /\sdata-event="([^"]*)"/.exec(match[0]);
    if (id) tags[id[1]] = match[0];
  }
  return tags;
}

const HAS_DATA_OPEN = /\sdata-open(?=[\s=>/])/;

test('rows that are not open have no data-open attribute', () => {
  const tags = rowTags(renderActivity(state(), { event: 'e2' }));
  assert.deepEqual(Object.keys(tags).sort(), ['e1', 'e2', 'e3'], 'the three rows are rendered');
  assert.match(tags.e2, /\sdata-open="true"/, 'the open row has data-open="true"');
  for (const id of ['e1', 'e3']) {
    assert.ok(!HAS_DATA_OPEN.test(tags[id]), `row ${id} is not open and must have no data-open attribute, got: ${tags[id]}`);
  }
});

test('with no open event no row has a data-open attribute', () => {
  const tags = rowTags(renderActivity(state(), {}));
  assert.equal(Object.keys(tags).length, 3, 'the three rows are rendered');
  for (const [id, tag] of Object.entries(tags)) {
    assert.ok(!HAS_DATA_OPEN.test(tag), `row ${id} must have no data-open attribute when nothing is open, got: ${tag}`);
  }
});
