/** The visible suite of the notice list. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupByDay, renderNoticeList, severityOf } from '../src/view/notice-list.js';

/** Three notices of two days, oldest first. */
const NOTICES = [
  { id: 'x-1', at: '2026-01-05T09:00:00Z' },
  { id: 'x-2', at: '2026-01-05T15:30:00Z' },
  { id: 'x-3', at: '2026-01-06T08:00:00Z' },
];

test('groupByDay makes one group for each day, the newest day first', () => {
  const days = groupByDay(NOTICES).map((group) => group.day);
  assert.deepEqual(days, ['2026-01-06', '2026-01-05']);
});

test('groupByDay puts the newest notice of a day first', () => {
  const ids = groupByDay(NOTICES).map((group) => group.notices.map((notice) => notice.id));
  assert.deepEqual(ids, [['x-3'], ['x-2', 'x-1']]);
});

test('groupByDay does not change its argument', () => {
  groupByDay(NOTICES);
  const ids = NOTICES.map((notice) => notice.id);
  assert.deepEqual(ids, ['x-1', 'x-2', 'x-3']);
});

test('severityOf keeps the three levels', () => {
  for (const level of ['info', 'warning', 'critical']) assert.equal(severityOf(level), level);
});

test('renderNoticeList shows each open notice and no dismissed notice', () => {
  const html = renderNoticeList();
  const titles = ['Backup finished', 'Disk space is low on db-2', 'Certificate expires in 7 days', 'Deploy finished', 'Payment service is down'];
  for (const title of titles) assert.ok(html.includes(title), title);
  assert.ok(!html.includes('Old test alert'));
});

test('renderNoticeList shows the day of each group and the time of each notice', () => {
  const html = renderNoticeList();
  for (const day of ['Mon 9 Mar 2026', 'Sun 8 Mar 2026', 'Sat 7 Mar 2026']) assert.ok(html.includes(day), day);
  for (const time of ['14:05', '09:30', '19:42', '11:20', '06:15']) assert.ok(html.includes(time), time);
});
