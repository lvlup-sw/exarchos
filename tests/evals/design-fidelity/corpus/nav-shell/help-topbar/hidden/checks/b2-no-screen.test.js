/** A hidden gold test of a path with no screen. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderShell } from '../src/app/shell.js';
import { trailLabels } from '../src/app/trail.js';

test('trailLabels ends with Not found after the deepest node that the path reaches', () => {
  assert.deepEqual(trailLabels('/guides/unknown'), ['Help', 'Guides', 'Not found']);
  assert.deepEqual(trailLabels('/guides/install/linux'), ['Help', 'Guides', 'Install', 'Not found']);
  assert.deepEqual(trailLabels('/nope'), ['Help', 'Not found']);
});

test('renderShell shows the not-found screen and the Not found crumb', () => {
  const html = renderShell('/guides/unknown');
  assert.ok(html.includes('We cannot find that page'));
  assert.ok(html.includes('Not found'));
});
