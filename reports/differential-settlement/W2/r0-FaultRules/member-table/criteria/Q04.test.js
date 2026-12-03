/** Q04: below its head, the loading screen shows the status banner only, in the place of the table. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderMembersPage } from '../src/admin/members/page.js';

const NOW = '2026-03-10T12:00:00Z';
const OWNER = { id: 'm-1', role: 'owner' };
const TEAM = [
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: '2026-03-07T12:00:00Z', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-5', name: 'Tomas Vidal', email: 'tomas@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-09-08T13:00:00Z' },
];

/** Returns the markup after the head of the screen, and the same markup as collapsed text. */
function belowHead(state) {
  const html = renderMembersPage(state);
  const end = html.indexOf('</header>');
  assert.ok(end >= 0, 'the head of the screen is present, so the part below it can be read');
  const below = html.slice(end + '</header>'.length);
  const text = below.replace(/<[^>]*>/g, ' ').replace(/&hellip;/g, '…').replace(/\s+/g, ' ').trim();
  return { html, below, text };
}

for (const selection of [[], ['m-4', 'm-5']]) {
  test(`loading shows the status banner only below the head (selection of ${selection.length})`, () => {
    const state = { viewer: OWNER, members: TEAM, query: '', selection, status: 'loading', now: NOW };
    const { html, below, text } = belowHead(state);

    assert.ok(html.includes('id="members-filter"'), 'condition: the screen is rendered with its head for status loading');
    assert.equal((below.match(/role="status"/g) ?? []).length, 1, 'loading shows one status banner below the head');
    assert.equal(text, 'Loading members…', 'the banner is all that shows below the head: no other text');
    assert.ok(!below.includes('role="alert"'), 'loading shows no alert banner');
    assert.ok(!below.includes('id="members-table"'), 'the banner stands in the place of the table: no members table');
    assert.ok(!/<table|<tr|<input|<button|data-member-id/.test(below), 'nothing else shows below the head: no table, row, checkbox or bulk button');
    for (const member of TEAM) {
      assert.ok(!below.includes(member.name) && !below.includes(member.email), `no member row while loading: ${member.name}`);
    }
  });
}
