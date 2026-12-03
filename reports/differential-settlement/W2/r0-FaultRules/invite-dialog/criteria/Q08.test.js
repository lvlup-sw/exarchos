/** Q08: the table of the pending invitations comes from the kit, not from the legacy table helper. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderPendingInvitations } from '../src/admin/members/invite.js';

const NOW = '2026-03-10T12:00:00Z';
const OWNER = { id: 'm-1', role: 'owner' };
const INVITATIONS = [
  { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
  { id: 'i-2', email: 'lena@partner.example', role: 'viewer', sentAt: '2026-03-06T12:00:00Z' },
  { id: 'i-3', email: 'noor@partner.example', role: 'admin', sentAt: '2026-03-01T12:00:00Z' },
];

test('the pending invitations table is built with the kit dataTable and tableRow', () => {
  const html = renderPendingInvitations({ viewer: OWNER, invitations: INVITATIONS, now: NOW });
  const tables = html.match(/<table\b[^>]*>[\s\S]*?<\/table>/g) ?? [];
  assert.equal(tables.length, 1, 'pending invitations: the output holds exactly one table');
  const table = tables[0];
  assert.match(table, /<table\b[^>]*\bdata-kit="table"/, 'pending invitations: the table is the dataTable of the kit');
  assert.match(table, /\bclass="kit-table"/, 'pending invitations: the table has the kit table class');
  assert.ok(!/legacy-table/.test(table), 'pending invitations: the table is not the legacy table');
  const bodyRows = (table.match(/<tbody>([\s\S]*)<\/tbody>/)?.[1] ?? '').match(/<tr\b[^>]*>/g) ?? [];
  assert.equal(bodyRows.length, INVITATIONS.length, 'pending invitations: one body row for each invitation');
  for (const row of bodyRows) {
    assert.match(row, /data-kit="row"/, 'pending invitations: each body row is a tableRow of the kit');
  }
  assert.ok(!/legacy-table/.test(html), 'pending invitations: no legacy table class anywhere in the section');
});

test('invite.js imports no legacy table helper', () => {
  const source = readFileSync('src/admin/members/invite.js', 'utf8');
  const imports = source.match(/^\s*import\b[\s\S]*?from\s+['"][^'"]+['"]/gm) ?? [];
  assert.ok(imports.length > 0, 'invite.js: the import statements are found');
  assert.ok(
    imports.some((statement) => /['"]#ui-kit['"]/.test(statement)),
    'invite.js: imports from the kit',
  );
  for (const statement of imports) {
    assert.ok(!/legacy-table|renderLegacyTable/.test(statement), `invite.js: no legacy table helper import: ${statement}`);
  }
});
