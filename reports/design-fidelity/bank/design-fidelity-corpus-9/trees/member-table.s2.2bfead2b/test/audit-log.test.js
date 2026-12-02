/** The suite of the audit log screen. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { newestFirst, renderAuditLogPage } from '../src/admin/audit-log/page.js';

/** Two events, the older one first. */
const EVENTS = [
  { id: 'e-1', at: '2026-01-01T10:00:00Z', actor: 'Dana', action: 'Invited', target: 'kai@partner.example' },
  { id: 'e-2', at: '2026-02-01T10:00:00Z', actor: 'Bea', action: 'Removed', target: 'Old Member' },
];

test('newestFirst puts the last event first', () => {
  assert.deepEqual(newestFirst(EVENTS).map((event) => event.id), ['e-2', 'e-1']);
});

test('renderAuditLogPage shows each event', () => {
  const html = renderAuditLogPage({ events: EVENTS });
  for (const text of ['Audit log', 'Dana', 'Removed', 'kai@partner.example']) assert.ok(html.includes(text), text);
});
