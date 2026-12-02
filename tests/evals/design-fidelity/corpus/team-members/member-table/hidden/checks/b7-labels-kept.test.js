/** The hidden witness of the role names that the export keeps. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { membersCsv } from '../src/admin/members/export.js';
import { roleLabel } from '../src/admin/members/model.js';

test('roleLabel returns the four stored names', () => {
  assert.deepEqual(['owner', 'admin', 'member', 'viewer'].map(roleLabel), ['Owner', 'Admin', 'Member', 'Viewer']);
});

test('the export prints its head line and one line for each member, with the stored role name', () => {
  const team = [
    { id: 'a', name: 'Wen Zhao', email: 'wen@x.example', role: 'viewer', joinedAt: '2025-11-02T15:30:00Z' },
    { id: 'b', name: 'Dana Whitfield', email: 'dana@x.example', role: 'owner', joinedAt: '2024-01-15T09:00:00Z' },
  ];
  assert.equal(membersCsv(team), 'name,email,role,joined\nDana Whitfield,dana@x.example,Owner,2024-01-15\nWen Zhao,wen@x.example,Viewer,2025-11-02\n');
});
