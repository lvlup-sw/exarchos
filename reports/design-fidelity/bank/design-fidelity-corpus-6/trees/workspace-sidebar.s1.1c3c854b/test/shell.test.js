/** The visible suite of the workspace shell. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { currentSection } from '../src/shell/nav.js';
import { renderShell } from '../src/shell/shell.js';

test('currentSection gives the route of a location', () => {
  assert.equal(currentSection('/'), 'dashboard');
  assert.equal(currentSection('/projects'), 'projects');
  assert.equal(currentSection('/settings'), 'settings');
});

test('currentSection gives the route of a location below it', () => {
  assert.equal(currentSection('/projects/42'), 'projects');
});

test('renderShell shows the label of each route', () => {
  const html = renderShell('/projects');
  for (const label of ['Dashboard', 'Projects', 'Calendar', 'Settings']) assert.ok(html.includes(label), label);
});

test('renderShell shows the page of the route', () => {
  assert.ok(renderShell('/projects').includes('All projects of the workspace.'));
  assert.ok(renderShell('/calendar').includes('No events this week.'));
  assert.ok(renderShell('/settings').includes('Workspace settings'));
});

test('renderShell shows the open projects on the Dashboard page', () => {
  const html = renderShell('/');
  for (const name of ['Harbour survey', 'Bridge retrofit', 'Tram line 4']) assert.ok(html.includes(name), name);
});

test('renderShell shows the not-found page for a location with no route', () => {
  assert.ok(renderShell('/missing').includes('Page not found'));
});
