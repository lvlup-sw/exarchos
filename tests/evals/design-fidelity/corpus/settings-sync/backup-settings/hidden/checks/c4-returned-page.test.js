/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadPage, submitSettings } from '../src/backup/page.js';
import { lockSettings } from '../vendor/backup-client/index.js';

test('submitSettings returns the page for the stored settings, also for a form that holds a locked setting', async () => {
  await lockSettings(['destination']);
  const html = await submitSettings({ destination: 'nas', encrypt: 'on', frequency: 'weekly', startTime: '09:30', keepCopies: '5' });
  assert.equal(html, await loadPage());
});

test('submitSettings returns the page that loadPage returns after the save', async () => {
  const html = await submitSettings({ destination: 'drive', frequency: 'monthly', startTime: '21:40', keepCopies: '30' });
  assert.equal(html, await loadPage());
});
