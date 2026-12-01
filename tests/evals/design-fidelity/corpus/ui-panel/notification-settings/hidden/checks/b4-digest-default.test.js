/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSettings } from '../src/settings/model.js';

test('normalizeSettings gives the default choice for a digest that is not a choice', () => {
  assert.equal(normalizeSettings({ email: true, digest: 'hourly' }).digest, 'weekly');
  assert.equal(normalizeSettings({ email: true, digest: 'constructor' }).digest, 'weekly');
  assert.equal(normalizeSettings({ email: true, digest: 7 }).digest, 'weekly');
});

test('normalizeSettings keeps a digest that is a choice', () => {
  assert.equal(normalizeSettings({ email: true, digest: 'never' }).digest, 'never');
  assert.equal(normalizeSettings({ email: true, digest: 'daily' }).digest, 'daily');
});
