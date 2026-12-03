/** The visible suite of the sync preferences page. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseForm } from '../src/prefs/model.js';
import { loadPage, renderPreferencesPage, submitPreferences } from '../src/prefs/page.js';

/** The preferences of one device with sync on. */
const PREFS = { syncEnabled: true, interval: 30, wifiOnly: false, conflictPolicy: 'ask', deviceName: 'Studio laptop' };

test('parseForm reads the switches, the interval and the text fields', () => {
  const form = { syncEnabled: 'on', interval: '15', wifiOnly: 'on', conflictPolicy: 'newest', deviceName: 'Studio laptop' };
  assert.deepEqual(parseForm(form), { syncEnabled: true, interval: 15, wifiOnly: true, conflictPolicy: 'newest', deviceName: 'Studio laptop' });
});

test('parseForm reads a switch that sends no field as off', () => {
  const form = { syncEnabled: 'on', interval: '60', conflictPolicy: 'ask', deviceName: 'Studio laptop' };
  assert.deepEqual(parseForm(form), { syncEnabled: true, interval: 60, wifiOnly: false, conflictPolicy: 'ask', deviceName: 'Studio laptop' });
});

test('parseForm reads a form with sync off', () => {
  const form = { conflictPolicy: 'local', deviceName: 'Studio laptop' };
  assert.deepEqual(parseForm(form), { syncEnabled: false, conflictPolicy: 'local', deviceName: 'Studio laptop' });
});

test('renderPreferencesPage shows each label and the device name', () => {
  const html = renderPreferencesPage(PREFS);
  const texts = ['Sync preferences', 'Sync this device', 'Sync every', 'Wi-Fi only', 'When two edits conflict', 'Device name', 'Discard', 'Save'];
  for (const text of [...texts, 'value="Studio laptop"']) assert.ok(html.includes(text), text);
});

test('renderPreferencesPage escapes the device name', () => {
  const html = renderPreferencesPage({ ...PREFS, deviceName: 'A <b> C' });
  assert.ok(!html.includes('<b>'));
});

test('submitPreferences saves the form, and loadPage shows the saved preferences', async () => {
  const form = { syncEnabled: 'on', interval: '60', conflictPolicy: 'newest', deviceName: 'Kitchen tablet' };
  assert.ok((await submitPreferences(form)).includes('value="Kitchen tablet"'));
  assert.ok((await loadPage()).includes('value="Kitchen tablet"'));
});
