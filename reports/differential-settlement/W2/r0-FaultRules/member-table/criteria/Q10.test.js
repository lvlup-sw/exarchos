/** Q10: ready list, empty search, team with no member. The heading "No members yet" stands in the place of the table. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderMembersPage } from '../src/admin/members/page.js';

const NOW = '2026-03-10T12:00:00Z';
const OWNER = { id: 'm-1', role: 'owner' };

/** Returns the collapsed text of each h2 element of the html. */
function h2Texts(html) {
  return [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((match) => match[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
}

test('Q10: a ready team with no member and an empty search shows the heading "No members yet" in place of the table', () => {
  const state = { viewer: OWNER, members: [], query: '', selection: [], status: 'ready', now: NOW };
  assert.equal(state.members.length, 0, 'Q10 condition: the team has no member');
  assert.equal(state.query, '', 'Q10 condition: the search is empty');
  const html = renderMembersPage(state);
  assert.ok(html.includes('id="members-filter"'), 'Q10 condition: the screen renders its head, so the ready screen is shown');
  assert.deepEqual(
    h2Texts(html).filter((text) => text === 'No members yet'),
    ['No members yet'],
    'Q10: an h2 heading with exactly the text "No members yet" must show',
  );
  assert.ok(!/id="members-table"/.test(html), 'Q10: the heading stands in the place of the table, so no members table shows');
  assert.ok(!/<table\b/.test(html), 'Q10: no table of any kind shows in the empty team state');
  assert.ok(!/No members match/.test(html), 'Q10: the heading of the search with no match must not show for an empty team');
});
