import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderWallboard } from '../src/dashboard/page.js';
import { createState } from '../src/store/state.js';

const EVENTS = [
  { id: 'e1', kind: 'deploy', at: '2026-05-04T09:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.0' },
  { id: 'e2', kind: 'note', at: '2026-05-04T15:30:00Z', actor: 'Ines Costa', title: 'Runbook updated' },
  { id: 'e3', kind: 'alert', at: '2026-05-05T10:15:00Z', actor: 'Pager', title: 'Queue depth is high' },
  { id: 'e4', kind: 'deploy', at: '2026-05-06T11:00:00Z', actor: 'Lee Park', title: 'Deployed search 1.4.1' },
  { id: 'e5', kind: 'note', at: '2026-05-06T11:30:00Z', actor: 'Ines Costa', title: 'Paging rota changed' },
  { id: 'e6', kind: 'alert', at: '2026-05-06T11:45:00Z', actor: 'Pager', title: 'Disk usage is high' },
];

const state = createState({ now: '2026-05-06T12:00:00Z', activity: { status: 'ready', events: EVENTS } });

test('the wallboard keeps the old Recent activity list and has no Activity panel', () => {
  const html = renderWallboard(state);
  assert.ok(html.includes('<main'), 'the wallboard renders a main region');
  assert.ok(html.includes('Runbook updated'), 'the state holds events that the old list can show (wallboard shows the events of the last five)');
  assert.doesNotMatch(html, /data-panel="activity"/, 'decision: the wallboard has no Activity panel');

  const match = html.match(/<section[^>]*data-panel="recent"[^>]*>[\s\S]*?<\/section>/);
  assert.ok(match, 'decision: the wallboard still shows the old Recent activity list (data-panel="recent")');
  const section = match[0];
  assert.match(section, /<h2[^>]*>\s*Recent activity\s*<\/h2>/, 'decision: the old list keeps the title Recent activity');

  const titles = [...section.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
  assert.equal(titles.length, 5, 'decision: the old list shows the last five events');
  assert.ok(!section.includes('Deployed search 1.4.0'), 'decision: the old list drops the sixth newest stored event');
  const order = ['Disk usage is high', 'Paging rota changed', 'Deployed search 1.4.1', 'Queue depth is high', 'Runbook updated'];
  order.forEach((title, i) => {
    assert.ok(titles[i] && titles[i].includes(title), `decision: old list row ${i + 1} is "${title}" (newest stored first)`);
  });
  assert.doesNotMatch(section, /data-day=|data-filter=/, 'decision: the old list has no day groups or filters');
});
