/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadPage, submitPreferences } from '../src/prefs/page.js';
import { readPreferences, writeLog, writePreferences } from '../vendor/prefs-client/index.js';

test('submitPreferences gives the preferences of the form to the client', async () => {
  const before = writeLog().length;
  await submitPreferences({ syncEnabled: 'on', interval: '15', wifiOnly: 'on', conflictPolicy: 'local', deviceName: 'Attic desktop' });
  assert.ok(writeLog().length > before);
  assert.deepEqual(readPreferences(), { syncEnabled: true, interval: 15, wifiOnly: true, conflictPolicy: 'local', deviceName: 'Attic desktop' });
});

test('loadPage shows what the client holds, also after a write that the page did not make', async () => {
  writePreferences({ deviceName: 'Garden shed' });
  assert.ok((await loadPage()).includes('value="Garden shed"'));
});

test('submitPreferences returns the page for what the client holds', async () => {
  const html = await submitPreferences({ conflictPolicy: 'ask', deviceName: 'Hall phone' });
  assert.ok(html.includes('value="Hall phone"'));
  assert.equal(readPreferences().deviceName, 'Hall phone');
  assert.equal(readPreferences().interval, 15);
});
