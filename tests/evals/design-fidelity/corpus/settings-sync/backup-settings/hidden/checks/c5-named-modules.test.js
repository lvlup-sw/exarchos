/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from '../src/backup/choices.js';
import { readForm } from '../src/backup/model.js';
import { loadPage, submitSettings } from '../src/backup/page.js';
import { renderBackupPage } from '../src/backup/view.js';

test('each function is an export of its module', () => {
  for (const entry of [readForm, renderBackupPage, loadPage, submitSettings]) assert.equal(typeof entry, 'function');
});

test('the three lists are exports of choices.js, and each entry holds a value and a label', () => {
  assert.deepEqual([DESTINATIONS.length, FREQUENCIES.length, COPY_COUNTS.length], [4, 3, 3]);
  for (const entry of [...DESTINATIONS, ...FREQUENCIES, ...COPY_COUNTS]) assert.ok('value' in entry && 'label' in entry);
});
