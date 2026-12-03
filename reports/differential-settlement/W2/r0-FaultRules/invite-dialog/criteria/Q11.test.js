/** Q11: the change leaves page.js, page.css, actions.js and export.js of src/admin/members/ as they are. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderMembersPage } from '../src/admin/members/page.js';

/** The SHA-256 of each file before the change, with line ends read as LF. */
const ORIGINAL = {
  'src/admin/members/page.js': 'cf4d1d56dfce084f1d1084643dd7d3b847e382367e2ca1a5ef967aead13c1818',
  'src/admin/members/page.css': 'dddb1aaae84e965e6525778e94acc7536b404d20c2a178153f7b425f185dd7b0',
  'src/admin/members/actions.js': '8c24098a3fb0a27596439f400f1e5bf18a63d7c2f10509978bda855e1ee1081b',
  'src/admin/members/export.js': 'bd68dc5a034a2ba1550b7ce52dc327c0fb061e7529056287971ced74cae6bf0a',
};

for (const [path, expected] of Object.entries(ORIGINAL)) {
  test(`${path} is unchanged by the invitation dialog change`, () => {
    const text = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
    const actual = createHash('sha256').update(text).digest('hex');
    assert.equal(actual, expected, `Q11: ${path} must stay as it is, so the members page does not open the dialog or show the list`);
  });
}

test('the members page renders no dialog and no pending list', () => {
  const members = [{ id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', joinedAt: '2025-01-15T09:00:00Z' }];
  const html = renderMembersPage({ members, query: '' });
  assert.ok(html.includes('data-member-id="m-1"'), 'Q11: the members page still renders its member row');
  assert.ok(!html.includes('<dialog'), 'Q11: the members page does not open the invitation dialog');
  assert.ok(!html.includes('id="invite-form"'), 'Q11: the members page holds no invitation form');
  assert.ok(!html.includes('kai@partner.example'), 'Q11: the members page shows no pending invitation list');
});
