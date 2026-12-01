/** A hidden gold test of the summary limit. It runs from `.gold/` in the tree, so the import path starts one level up. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderProjectList, shortSummary } from '../src/projects/list.js';

/** Returns a summary of an exact length, made of short words. */
function summaryOf(length) {
  return 'plan the work and ship it. '.repeat(10).slice(0, length - 1).concat('x');
}

test('shortSummary keeps a summary of 96 characters whole', () => {
  const text = summaryOf(96);
  assert.equal(text.length, 96);
  assert.equal(shortSummary(text), text);
});

test('shortSummary cuts a summary of 97 characters to 95 characters and an ellipsis', () => {
  const text = summaryOf(97);
  assert.equal(shortSummary(text), `${text.slice(0, 95)}…`);
});

test('shortSummary gives 96 characters for a long summary', () => {
  const short = shortSummary(summaryOf(240));
  assert.equal(short.length, 96);
  assert.ok(short.endsWith('…'));
});

test('renderProjectList shows the short form of a long summary', () => {
  const text = summaryOf(180);
  const html = renderProjectList([{ id: 's-1', title: 'Long read', summary: text, owner: 'Sam Reyes', updatedOn: '2026-03-01', openTasks: 1, pinned: false, icon: 'book' }]);
  assert.ok(html.includes(`${text.slice(0, 95)}…`));
  assert.ok(!html.includes(text));
});
