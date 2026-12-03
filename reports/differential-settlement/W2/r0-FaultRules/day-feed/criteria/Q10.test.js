/** Q10: the link of the filter Deploys when the query holds range=7d. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedFilters, renderActivity } from '../src/dashboard/activity.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'note', at: '2026-05-04T15:30:00Z', actor: 'Ines Costa', title: 'Runbook updated' },
  { id: 'e3', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
];

const state = createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });
const query = { range: '7d' };

function unescapeAttr(text) {
  return text.replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&#x26;/gi, '&');
}

test('the filter Deploys links to ?range=7d&kind=deploy in feedFilters', () => {
  const filters = feedFilters(state, query);
  assert.deepEqual(filters.map((f) => f.id), ['all', 'deploy', 'alert', 'note'], 'the four filters are listed');
  const deploy = filters.find((f) => f.id === 'deploy');
  assert.equal(deploy.href, '?range=7d&kind=deploy', 'the href of the filter Deploys keeps range=7d and adds kind=deploy');
});

test('the chip of the filter Deploys has the href ?range=7d&kind=deploy in the panel', () => {
  const html = renderActivity(state, query);
  const tags = html.match(/<a\b[^>]*>/g) || [];
  const tag = tags.find((t) => /\sdata-filter="deploy"/.test(t));
  assert.ok(tag, 'the panel holds a chip with data-filter="deploy"');
  const href = /\shref="([^"]*)"/.exec(tag);
  assert.ok(href, 'the chip of Deploys has an href');
  assert.equal(unescapeAttr(href[1]), '?range=7d&kind=deploy', 'the rendered link of the filter Deploys keeps range=7d and adds kind=deploy');
});
