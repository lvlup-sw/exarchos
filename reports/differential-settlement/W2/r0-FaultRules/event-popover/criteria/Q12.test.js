/** Q12: shortDetail returns "No details." for a detail text that is missing or only white space. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shortDetail } from '../src/dashboard/event-detail.js';

const NONE = 'No details.';

test('shortDetail returns "No details." for an empty text', () => {
  assert.equal(shortDetail(''), NONE, 'Q12: an empty detail text must give "No details."');
});

test('shortDetail returns "No details." for a text of spaces', () => {
  assert.equal(shortDetail('   '), NONE, 'Q12: a detail text of spaces must give "No details."');
});

test('shortDetail returns "No details." for a text of tabs and new lines', () => {
  assert.equal(shortDetail('\n\t \r\n  '), NONE, 'Q12: a detail text of tabs and new lines must give "No details."');
});

test('shortDetail returns "No details." for a missing text', () => {
  assert.equal(shortDetail(undefined), NONE, 'Q12: an undefined detail text must give "No details."');
  assert.equal(shortDetail(null), NONE, 'Q12: a null detail text must give "No details."');
  assert.equal(shortDetail(), NONE, 'Q12: a call with no argument must give "No details."');
});

test('shortDetail keeps a real text apart from the missing case', () => {
  assert.equal(shortDetail('The restart steps are new.'), 'The restart steps are new.', 'Q12: a real detail text must not give "No details."');
});
