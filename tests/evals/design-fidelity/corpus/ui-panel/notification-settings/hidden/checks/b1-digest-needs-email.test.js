/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSettings } from '../src/settings/model.js';

test('normalizeSettings turns the digest off when email is off', () => {
  assert.equal(normalizeSettings({ email: false, digest: 'daily' }).digest, 'never');
  assert.equal(normalizeSettings({ email: false, push: true, digest: 'weekly' }).digest, 'never');
});

test('normalizeSettings keeps the digest when email is on', () => {
  assert.equal(normalizeSettings({ email: true, digest: 'daily' }).digest, 'daily');
});
