/** A hidden gold test of the card order. It runs from `.gold/` in the tree, so the import path starts one level up. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderProjectList, sortProjects } from '../src/projects/list.js';

/** Returns a complete project with the given identifier, update day and pin. */
function project(id, updatedOn, pinned) {
  return { id, title: `Project ${id}`, summary: 'A short summary.', owner: 'Sam Reyes', updatedOn, openTasks: 2, pinned, icon: 'flag' };
}

/** Four projects. The two pinned ones have the oldest updates. */
const PROJECTS = [project('q-1', '2026-03-01', false), project('q-2', '2026-01-05', true), project('q-3', '2026-03-09', false), project('q-4', '2026-01-20', true)];

test('sortProjects puts the pinned projects first, and the newest update first inside each group', () => {
  const ids = sortProjects(PROJECTS).map((entry) => entry.id);
  assert.deepEqual(ids, ['q-4', 'q-2', 'q-3', 'q-1']);
});

test('sortProjects puts the newest update first when each project is pinned', () => {
  const pinned = [project('r-1', '2026-02-02', true), project('r-2', '2026-02-04', true), project('r-3', '2026-02-03', true)];
  const ids = sortProjects(pinned).map((entry) => entry.id);
  assert.deepEqual(ids, ['r-2', 'r-3', 'r-1']);
});

test('sortProjects returns a new list and leaves its argument as it was', () => {
  const sorted = sortProjects(PROJECTS);
  assert.notEqual(sorted, PROJECTS);
  assert.deepEqual(PROJECTS.map((entry) => entry.id), ['q-1', 'q-2', 'q-3', 'q-4']);
});

test('renderProjectList shows the cards in the order of sortProjects', () => {
  const html = renderProjectList(PROJECTS);
  const places = ['q-4', 'q-2', 'q-3', 'q-1'].map((id) => html.indexOf(`Project ${id}`));
  assert.ok(places.every((place) => place >= 0));
  assert.deepEqual([...places].sort((left, right) => left - right), places);
});
