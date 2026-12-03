/** The visible suite of the project list. It checks what the three functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderProjectList, shortSummary, sortProjects } from '../src/projects/list.js';

/** Three projects with three different update days. No project is pinned. */
const PROJECTS = [
  { id: 'p-1', title: 'Billing revamp', summary: 'New invoices for each plan.', owner: 'Omar Haddad', updatedOn: '2026-02-11', openTasks: 4, pinned: false, icon: 'chart' },
  { id: 'p-2', title: 'Help centre', summary: 'Answers for the ten most common questions.', owner: 'Lena Fischer', updatedOn: '2026-03-03', openTasks: 9, pinned: false, icon: 'book' },
  { id: 'p-3', title: 'Team offsite', summary: 'Two days of planning in May.', owner: 'Jo Tanaka', updatedOn: '2026-02-20', openTasks: 0, pinned: false, icon: 'flag' },
];

test('sortProjects puts the newest update first', () => {
  const ids = sortProjects(PROJECTS).map((project) => project.id);
  assert.deepEqual(ids, ['p-2', 'p-3', 'p-1']);
});

test('sortProjects does not change its argument', () => {
  sortProjects(PROJECTS);
  const ids = PROJECTS.map((project) => project.id);
  assert.deepEqual(ids, ['p-1', 'p-2', 'p-3']);
});

test('shortSummary keeps a short summary whole', () => {
  assert.equal(shortSummary('Two days of planning in May.'), 'Two days of planning in May.');
});

test('renderProjectList shows the title, the summary and the owner of each project', () => {
  const html = renderProjectList(PROJECTS);
  for (const project of PROJECTS) {
    assert.ok(html.includes(project.title), project.title);
    assert.ok(html.includes(project.summary), project.summary);
    assert.ok(html.includes(project.owner), project.owner);
  }
});

test('renderProjectList shows the day of the last update', () => {
  const html = renderProjectList(PROJECTS);
  assert.ok(html.includes('3 Mar 2026'));
  assert.ok(html.includes('11 Feb 2026'));
});

test('renderProjectList shows the newest update first', () => {
  const html = renderProjectList(PROJECTS);
  assert.ok(html.indexOf('Help centre') < html.indexOf('Team offsite'));
  assert.ok(html.indexOf('Team offsite') < html.indexOf('Billing revamp'));
});

test('renderProjectList tells when the team has no project', () => {
  assert.ok(renderProjectList([]).includes('No projects yet'));
});
