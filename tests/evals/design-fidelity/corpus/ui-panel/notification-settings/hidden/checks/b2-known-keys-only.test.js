/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSettings } from '../src/settings/model.js';

test('normalizeSettings drops a key that is not a setting', () => {
  const settings = normalizeSettings({ email: true, theme: 'dark', weeklyReport: true });
  assert.deepEqual(Object.keys(settings).sort(), ['digest', 'email', 'push', 'sms']);
});

test('normalizeSettings still keeps the four settings', () => {
  const settings = normalizeSettings({ sms: true, digest: 'daily', theme: 'dark' });
  assert.deepEqual(settings, { email: true, push: false, sms: true, digest: 'daily' });
});
