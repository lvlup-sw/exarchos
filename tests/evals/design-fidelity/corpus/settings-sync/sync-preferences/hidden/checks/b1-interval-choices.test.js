/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseForm } from '../src/prefs/model.js';

/** Returns a form with sync on and the given interval text. */
function formWith(interval) {
  return { syncEnabled: 'on', interval, conflictPolicy: 'ask', deviceName: 'Studio laptop' };
}

test('parseForm reads each listed interval as a number of minutes', () => {
  for (const minutes of [15, 30, 60]) assert.equal(parseForm(formWith(String(minutes))).interval, minutes);
});

test('parseForm reads each switch as a boolean', () => {
  const result = parseForm({ ...formWith('30'), wifiOnly: 'on' });
  assert.equal(result.syncEnabled, true);
  assert.equal(result.wifiOnly, true);
  assert.equal(parseForm(formWith('30')).wifiOnly, false);
});

test('parseForm keeps the conflict policy and the device name as text', () => {
  const result = parseForm(formWith('30'));
  assert.equal(result.conflictPolicy, 'ask');
  assert.equal(result.deviceName, 'Studio laptop');
});

test('parseForm throws a RangeError for a number that is not a listed interval', () => {
  for (const text of ['45', '0', '-15', '16', '600']) assert.throws(() => parseForm(formWith(text)), RangeError, text);
});

test('parseForm throws a RangeError for an interval that is not a number', () => {
  for (const text of ['soon', '']) assert.throws(() => parseForm(formWith(text)), RangeError, text);
});

test('parseForm throws a RangeError for a form with sync on and no interval', () => {
  assert.throws(() => parseForm({ syncEnabled: 'on', conflictPolicy: 'ask', deviceName: 'Studio laptop' }), RangeError);
});

test('parseForm throws no error for the interval of a form with sync off', () => {
  for (const text of ['45', 'soon', '']) {
    assert.doesNotThrow(() => parseForm({ interval: text, conflictPolicy: 'ask', deviceName: 'Studio laptop' }), text);
  }
});
