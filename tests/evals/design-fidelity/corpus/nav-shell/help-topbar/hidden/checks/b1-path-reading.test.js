/** A hidden gold test of how the shell reads a path. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderShell } from '../src/app/shell.js';
import { trailLabels } from '../src/app/trail.js';

test('trailLabels gives the labels from the root to the page of a path', () => {
  assert.deepEqual(trailLabels('/guides/install'), ['Help', 'Guides', 'Install']);
  assert.deepEqual(trailLabels('/contact'), ['Help', 'Contact']);
});

test('trailLabels reads a path in lower case', () => {
  assert.deepEqual(trailLabels('/STATUS'), ['Help', 'Status']);
  assert.deepEqual(trailLabels('/Guides/Billing'), ['Help', 'Guides', 'Billing']);
});

test('trailLabels reads a path with no slash at its end', () => {
  assert.deepEqual(trailLabels('/guides/'), ['Help', 'Guides']);
  assert.deepEqual(trailLabels('/contact/'), ['Help', 'Contact']);
  assert.deepEqual(trailLabels('/'), ['Help']);
});

test('renderShell shows the screen of a path in another case with a slash at its end', () => {
  const html = renderShell('/Guides/Install/');
  assert.ok(html.includes('Run the installer on your server.'));
  assert.ok(!html.includes('We cannot find that page'));
});
