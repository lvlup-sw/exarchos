/** A hidden gold test of the size entry. It runs from `.gold/` in the tree, so the import path starts one level up. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fileSizeLabel } from '../src/shelf/shelf.js';

test('fileSizeLabel writes each size under 1024 bytes in bytes', () => {
  assert.equal(fileSizeLabel(0), '0 B');
  assert.equal(fileSizeLabel(1000), '1000 B');
  assert.equal(fileSizeLabel(1023), '1023 B');
});

test('fileSizeLabel writes 1024 bytes as one kilobyte', () => {
  assert.equal(fileSizeLabel(1024), '1.0 KB');
});

test('fileSizeLabel writes a size under one megabyte in kilobytes', () => {
  assert.equal(fileSizeLabel(1024 * 1000), '1000.0 KB');
  assert.equal(fileSizeLabel(1024 * 1023), '1023.0 KB');
});

test('fileSizeLabel writes megabytes of 1024 kilobytes', () => {
  assert.equal(fileSizeLabel(1024 * 1024), '1.0 MB');
  assert.equal(fileSizeLabel(5 * 1024 * 1024), '5.0 MB');
});
