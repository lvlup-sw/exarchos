/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseForm } from '../src/prefs/model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from '../src/prefs/options.js';
import { loadPage, renderPreferencesPage, submitPreferences } from '../src/prefs/page.js';

test('each function is an export of its module', () => {
  for (const entry of [parseForm, renderPreferencesPage, loadPage, submitPreferences]) assert.equal(typeof entry, 'function');
});

test('the two lists are exports of options.js, and each entry holds a value and a label', () => {
  for (const list of [SYNC_INTERVALS, CONFLICT_POLICIES]) {
    assert.equal(list.length, 3);
    for (const entry of list) assert.ok('value' in entry && 'label' in entry);
  }
});
