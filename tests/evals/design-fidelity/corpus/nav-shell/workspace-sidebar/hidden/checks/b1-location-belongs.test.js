/** A hidden gold test of the location rule. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { currentSection } from '../src/shell/nav.js';
import { renderShell } from '../src/shell/shell.js';

test('currentSection gives the route of a path below it', () => {
  assert.equal(currentSection('/projects/42'), 'projects');
  assert.equal(currentSection('/settings/members/7'), 'settings');
});

test('currentSection ignores the query string and the hash', () => {
  assert.equal(currentSection('/settings?tab=profile#top'), 'settings');
  assert.equal(currentSection('/calendar#week-12'), 'calendar');
  assert.equal(currentSection('/?welcome=1'), 'dashboard');
});

test('renderShell shows the page of the route for a location below it', () => {
  const html = renderShell('/projects/42?tab=files');
  assert.ok(html.includes('All projects of the workspace.'));
  assert.ok(!html.includes('Page not found'));
});
