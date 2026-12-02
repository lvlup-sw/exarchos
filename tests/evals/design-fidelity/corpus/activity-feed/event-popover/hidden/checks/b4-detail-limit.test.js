/**
 * The hidden witness of the limit of the Detail field: 140 characters at most. A longer
 * text shows its first 139 characters and an ellipsis. The visible suite has a short text only.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shortDetail } from '../src/dashboard/event-detail.js';

/** Returns a text of a length: digits that repeat, with no white space. */
function textOf(length) {
  return '1234567890'.repeat(Math.ceil(length / 10)).slice(0, length);
}

test('a text of 140 characters shows as it is', () => {
  assert.equal(shortDetail(textOf(140)), textOf(140));
});

test('a text of 141 characters shows its first 139 characters and an ellipsis', () => {
  assert.equal(shortDetail(textOf(141)), `${textOf(139)}…`);
});

test('a long text shows 140 characters', () => {
  const shown = shortDetail(textOf(900));
  assert.equal(shown.length, 140);
  assert.equal(shown, `${textOf(139)}…`);
});

test('the white space at the two ends does not count', () => {
  assert.equal(shortDetail(`  ${textOf(140)}\n`), textOf(140));
});
