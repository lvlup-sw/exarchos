/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSettings } from '../src/settings/model.js';

test('normalizeSettings gives an absent channel its default', () => {
  assert.deepEqual(normalizeSettings({ sms: true }), { email: true, push: false, sms: true, digest: 'weekly' });
  assert.deepEqual(normalizeSettings({ email: true, push: true, digest: 'daily' }), { email: true, push: true, sms: false, digest: 'daily' });
});

test('normalizeSettings returns three booleans and a string', () => {
  const settings = normalizeSettings({ email: true, push: null, sms: null, digest: 'daily' });
  assert.deepEqual(settings, { email: true, push: false, sms: false, digest: 'daily' });
  for (const key of ['email', 'push', 'sms']) assert.equal(typeof settings[key], 'boolean', key);
  assert.equal(typeof settings.digest, 'string');
});
