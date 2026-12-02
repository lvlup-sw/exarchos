/** The visible suite of the severity digest. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countLabel, groupBySeverity, renderDigest } from '../src/view/digest.js';

/** Five notices of the three levels in no time order. */
const NOTICES = [
  { id: 'y-1', severity: 'info', at: '2026-01-05T09:00:00Z' },
  { id: 'y-2', severity: 'critical', at: '2026-01-05T10:00:00Z' },
  { id: 'y-3', severity: 'warning', at: '2026-01-05T11:00:00Z' },
  { id: 'y-4', severity: 'critical', at: '2026-01-06T08:00:00Z' },
  { id: 'y-5', severity: 'info', at: '2026-01-04T17:00:00Z' },
];

/** Returns the text of an HTML string, with one space between two words. */
function textOf(html) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

test('groupBySeverity puts the levels in the order critical, warning, info', () => {
  const levels = groupBySeverity(NOTICES).map((group) => group.severity);
  assert.deepEqual(levels, ['critical', 'warning', 'info']);
});

test('groupBySeverity puts the newest notice of a level first', () => {
  const ids = groupBySeverity(NOTICES).map((group) => group.notices.map((notice) => notice.id));
  assert.deepEqual(ids, [['y-4', 'y-2'], ['y-3'], ['y-1', 'y-5']]);
});

test('groupBySeverity does not change its argument', () => {
  groupBySeverity(NOTICES);
  const ids = NOTICES.map((notice) => notice.id);
  assert.deepEqual(ids, ['y-1', 'y-2', 'y-3', 'y-4', 'y-5']);
});

test('countLabel writes a small count as a number', () => {
  assert.equal(countLabel(0), '0');
  assert.equal(countLabel(5), '5');
  assert.equal(countLabel(42), '42');
});

test('countLabel caps a large count', () => {
  assert.equal(countLabel(250), '99+');
  assert.equal(countLabel(1000), '99+');
});

test('renderDigest names each level', () => {
  const text = textOf(renderDigest('2026-03-09T16:00:00Z'));
  for (const name of ['Critical', 'Warning', 'Info']) assert.ok(text.includes(name), name);
});

test('renderDigest shows the age of the newest critical notice at the given time', () => {
  assert.ok(textOf(renderDigest('2026-03-09T16:00:00Z')).includes('1 h ago'));
  assert.ok(textOf(renderDigest('2026-03-09T17:10:00Z')).includes('3 h ago'));
});
