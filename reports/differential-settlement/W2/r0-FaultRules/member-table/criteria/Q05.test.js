/** Q05: the kit builds the member table, and nothing under src/admin/members/ uses the legacy table helper. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

import { renderMembersPage } from '../src/admin/members/page.js';

const NOW = '2026-03-10T12:00:00Z';
const OWNER = { id: 'm-1', role: 'owner' };
const TEAM = [
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: '2026-03-07T12:00:00Z', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-5', name: 'Tomas Vidal', email: 'tomas@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-09-08T13:00:00Z' },
];

/** Returns the paths of all files under a directory. */
function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** Returns the HTML of the member table element. */
function tableHtml() {
  const html = renderMembersPage({ viewer: OWNER, members: TEAM, query: '', selection: [], status: 'ready', now: NOW });
  const match = html.match(/<table\b[^>]*\bid="members-table"[^>]*>[\s\S]*?<\/table>/);
  assert.ok(match, 'the ready screen holds a table with id members-table');
  return match[0];
}

test('the member table has the markup of the kit dataTable', () => {
  const table = tableHtml();
  const open = table.match(/^<table\b[^>]*>/)[0];
  assert.ok(/\bdata-kit="table"/.test(open), 'the member table is built by kit dataTable (data-kit="table")');
  assert.ok(/\bclass="kit-table"/.test(open), 'the member table has the kit-table class of dataTable');
  assert.ok(!/legacy-table/.test(table), 'the member table has no legacy-table class');
});

test('each member row is built by the kit tableRow', () => {
  const table = tableHtml();
  const rows = [...table.matchAll(/<tr\b[^>]*\bdata-member-id="([^"]+)"[^>]*>/g)];
  assert.equal(rows.length, TEAM.length, 'the table has one body row for each member');
  assert.deepEqual(rows.map((row) => row[1]).sort(), TEAM.map((member) => member.id).sort(), 'each row keeps its data-member-id');
  for (const row of rows) {
    assert.ok(/\bdata-kit="row"/.test(row[0]), `row ${row[1]} is built by kit tableRow (data-kit="row")`);
    assert.ok(/\bclass="kit-table__row"/.test(row[0]), `row ${row[1]} has the kit-table__row class`);
  }
  const cells = [...table.matchAll(/<td\b[^>]*>/g)];
  assert.ok(cells.length > 0 && cells.every((cell) => /kit-table__cell/.test(cell[0])), 'each body cell is a kit-table__cell');
});

test('no file under src/admin/members/ imports the legacy table helper', () => {
  const files = filesUnder('src/admin/members').filter((path) => path.endsWith('.js'));
  assert.ok(files.length > 0, 'the members directory holds source files');
  for (const path of files) {
    const source = readFileSync(path, 'utf8');
    const importLines = source.match(/^\s*import\b[\s\S]*?from\s*['"][^'"]+['"]|^\s*import\s*['"][^'"]+['"]|\bimport\(\s*['"][^'"]+['"]\s*\)/gm) ?? [];
    for (const line of importLines) {
      assert.ok(!/legacy-table/.test(line), `${path} does not import the legacy table module`);
      assert.ok(!/renderLegacyTable/.test(line), `${path} does not import renderLegacyTable`);
    }
  }
});
