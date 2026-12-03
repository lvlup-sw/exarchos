import assert from 'node:assert/strict';
import { test } from 'node:test';

import { orderMembers, roleBadgeLabel } from '../src/admin/members/model.js';
import { renderMembersPage } from '../src/admin/members/page.js';

test('roleBadgeLabel keeps the built-in labels', () => {
  assert.deepEqual(['owner', 'admin', 'member', 'viewer'].map(roleBadgeLabel), ['Owner', 'Admin', 'Member', 'Read-only']);
});

test('roleBadgeLabel capitalizes each word of a custom role', () => {
  assert.equal(roleBadgeLabel('billing_manager'), 'Billing Manager');
  assert.equal(roleBadgeLabel('support-lead'), 'Support Lead');
  assert.equal(roleBadgeLabel('a_b-c'), 'A B C');
});

test('a custom role sorts after the built-in roles and shows its readable name', () => {
  const people = [
    { id: 'a', name: 'A', email: 'a@x.io', role: 'billing_manager' },
    { id: 'b', name: 'B', email: 'b@x.io', role: 'viewer' },
  ];
  assert.equal(orderMembers(people)[1].role, 'billing_manager');
  assert.match(renderMembersPage({ members: people }), /Billing Manager/);
});
