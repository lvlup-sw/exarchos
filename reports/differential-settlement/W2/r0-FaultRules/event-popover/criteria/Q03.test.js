import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shortDetail } from '../src/dashboard/event-detail.js';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

test('shortDetail of 141 characters with no white space is the first 139 characters and the ellipsis', () => {
  let text = '';
  for (let i = 0; i < 141; i += 1) text += ALPHABET[i % ALPHABET.length];
  assert.equal(text.length, 141, 'the input holds 141 characters');
  assert.ok(!/\s/.test(text), 'the input holds no white space');

  const result = shortDetail(text);
  assert.equal(result.length, 140, 'the cut detail has 140 characters in all, the ellipsis included');
  assert.equal(result, `${text.slice(0, 139)}…`, 'the cut detail is the first 139 characters and the ellipsis');
});
