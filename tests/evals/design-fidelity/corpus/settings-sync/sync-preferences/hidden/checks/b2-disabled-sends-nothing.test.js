/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseForm } from '../src/prefs/model.js';

/** The result of each form that has sync off. */
const OFF = { syncEnabled: false, conflictPolicy: 'ask', deviceName: 'Studio laptop' };

test('parseForm leaves out the interval of a form with sync off', () => {
  assert.deepEqual(parseForm({ interval: '15', conflictPolicy: 'ask', deviceName: 'Studio laptop' }), OFF);
});

test('parseForm leaves out the Wi-Fi rule of a form with sync off', () => {
  assert.deepEqual(parseForm({ wifiOnly: 'on', conflictPolicy: 'ask', deviceName: 'Studio laptop' }), OFF);
});

test('parseForm leaves out the two keys together', () => {
  assert.deepEqual(parseForm({ interval: '60', wifiOnly: 'on', conflictPolicy: 'ask', deviceName: 'Studio laptop' }), OFF);
});

test('parseForm keeps the two keys of a form with sync on', () => {
  const result = parseForm({ syncEnabled: 'on', interval: '60', wifiOnly: 'on', conflictPolicy: 'ask', deviceName: 'Studio laptop' });
  assert.deepEqual(result, { syncEnabled: true, interval: 60, wifiOnly: true, conflictPolicy: 'ask', deviceName: 'Studio laptop' });
});
