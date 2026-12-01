/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadPage, submitPreferences } from '../src/prefs/page.js';

test('submitPreferences returns the page that loadPage returns after the save, for a form with sync on', async () => {
  const html = await submitPreferences({ syncEnabled: 'on', interval: '60', wifiOnly: 'on', conflictPolicy: 'newest', deviceName: 'Attic desktop' });
  assert.equal(html, await loadPage());
});

test('submitPreferences returns the page for the stored preferences, also for a form with sync off', async () => {
  const html = await submitPreferences({ conflictPolicy: 'local', deviceName: 'Hall phone' });
  assert.equal(html, await loadPage());
});
