/** A hidden gold test of a location with no route. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { currentSection } from '../src/shell/nav.js';
import { renderShell } from '../src/shell/shell.js';

test('currentSection gives null for a location with no route', () => {
  assert.equal(currentSection('/missing'), null);
  assert.equal(currentSection('/missing/page?sort=name'), null);
});

test('renderShell marks no link as current and shows the not-found page', () => {
  const html = renderShell('/missing');
  assert.ok(!html.includes('aria-current'));
  assert.ok(html.includes('Page not found'));
});
