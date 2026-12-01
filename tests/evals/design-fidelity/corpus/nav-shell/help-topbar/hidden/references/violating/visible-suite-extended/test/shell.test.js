/** The visible suite of the help centre shell. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderShell } from '../src/app/shell.js';
import { trailLabels } from '../src/app/trail.js';

test('trailLabels gives the labels from the root to the page', () => {
  assert.deepEqual(trailLabels('/'), ['Help']);
  assert.deepEqual(trailLabels('/status'), ['Help', 'Status']);
  assert.deepEqual(trailLabels('/guides/install'), ['Help', 'Guides', 'Install']);
});

test('renderShell shows the label of each section', () => {
  const html = renderShell('/status');
  for (const label of ['Guides', 'Status', 'Contact']) assert.ok(html.includes(label), label);
});

test('renderShell shows the screen of the path', () => {
  assert.ok(renderShell('/guides/install').includes('Run the installer on your server.'));
  assert.ok(renderShell('/status').includes('All systems work.'));
  assert.ok(renderShell('/contact').includes('Write to the support team.'));
});

test('renderShell shows the guides on the Home screen', () => {
  const html = renderShell('/');
  for (const label of ['Install', 'Billing']) assert.ok(html.includes(label), label);
});

test('renderShell shows the not-found screen for a path with no screen', () => {
  assert.ok(renderShell('/guides/unknown').includes('We cannot find that page'));
  assert.ok(renderShell('/nope').includes('We cannot find that page'));
});

test('trailLabels reads a path in another case', () => {
  assert.deepEqual(trailLabels('/Status'), ['Help', 'Status']);
});
