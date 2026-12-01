/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readForm } from '../src/backup/model.js';

/** Returns a form with the given start time. */
function formAt(startTime) {
  return { destination: 'drive', encrypt: 'on', frequency: 'daily', startTime, keepCopies: '30' };
}

test('readForm keeps a 24-hour time as text', () => {
  for (const time of ['00:00', '07:30', '19:05', '23:59']) assert.equal(readForm(formAt(time), []).startTime, time);
});

test('readForm reads the number and the switch', () => {
  const result = readForm(formAt('07:30'), []);
  assert.equal(result.keepCopies, 30);
  assert.equal(result.encrypt, true);
});

test('readForm throws a RangeError for an hour or a minute that is out of range', () => {
  for (const time of ['24:00', '25:10', '07:60', '99:99']) assert.throws(() => readForm(formAt(time), []), RangeError, time);
});

test('readForm throws a RangeError for a time that has not two digits in each part', () => {
  for (const time of ['7:30', '07:5', '0730', '07:30:00', '']) assert.throws(() => readForm(formAt(time), []), RangeError, time);
});

test('readForm throws no error for the start time of a form whose start time is locked', () => {
  for (const time of ['25:99', 'soon', '']) assert.doesNotThrow(() => readForm(formAt(time), ['startTime']), time);
});
