/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadPage, submitSettings } from '../src/backup/page.js';
import { fetchSettings, lockSettings, saveSettings, savedPatches } from '../vendor/backup-client/index.js';

test('submitSettings gives the settings of the form to the client', async () => {
  const before = savedPatches().length;
  await submitSettings({ destination: 'nas', frequency: 'monthly', startTime: '21:40', keepCopies: '5' });
  assert.ok(savedPatches().length > before);
  assert.deepEqual((await fetchSettings()).values, { destination: 'nas', encrypt: false, frequency: 'monthly', startTime: '21:40', keepCopies: 5 });
});

test('loadPage shows what the client holds, also after a save that the page did not make', async () => {
  await saveSettings({ startTime: '04:45', encrypt: true });
  assert.ok((await loadPage()).includes('value="04:45"'));
});

test('submitSettings reads the locked keys from the client at each call', async () => {
  await lockSettings(['encrypt']);
  await submitSettings({ destination: 'nas', frequency: 'monthly', startTime: '04:45', keepCopies: '5' });
  assert.equal((await fetchSettings()).values.encrypt, true);
});
