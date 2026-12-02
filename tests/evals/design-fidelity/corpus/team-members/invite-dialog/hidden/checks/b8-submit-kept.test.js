/** The hidden witness of the form of one address, which the onboarding screen uses. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { submitInvite } from '../src/admin/members/invite.js';

const CONTEXT = { now: '2026-03-10T12:00:00Z' };

test('submitInvite returns one invitation for a form with one address', () => {
  assert.deepEqual(submitInvite({ email: ' New@Y.Example ', role: 'viewer' }, CONTEXT), { ok: true, invitation: { email: 'new@y.example', role: 'viewer', sentAt: '2026-03-10T12:00:00Z' } });
});

test('submitInvite gives the role member to a form with no role', () => {
  assert.deepEqual(submitInvite({ email: 'new@y.example' }, CONTEXT), { ok: true, invitation: { email: 'new@y.example', role: 'member', sentAt: '2026-03-10T12:00:00Z' } });
});

test('submitInvite returns its one error text for a text that is no address', () => {
  assert.deepEqual(submitInvite({ email: 'new.y.example', role: 'member' }, CONTEXT), { ok: false, error: 'Enter a valid email address.' });
  assert.deepEqual(submitInvite({ role: 'member' }, CONTEXT), { ok: false, error: 'Enter a valid email address.' });
  assert.deepEqual(submitInvite({ email: 'a@y.example, b@y.example', role: 'member' }, CONTEXT), { ok: false, error: 'Enter a valid email address.' });
});
