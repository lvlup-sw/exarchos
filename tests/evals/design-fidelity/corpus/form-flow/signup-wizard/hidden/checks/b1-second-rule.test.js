/** A hidden gold test. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateStep } from '../src/signup/flow.js';

test('validateStep reports a value that fails the second rule of its field', () => {
  assert.deepEqual(validateStep('account', { email: 'ada@example', password: 'short' }), {
    email: 'Email address must be a valid email address.',
    password: 'Password must have 8 characters or more.',
  });
  assert.deepEqual(validateStep('profile', { displayName: 'A'.repeat(31) }), { displayName: 'Display name must have 30 characters or fewer.' });
  assert.deepEqual(validateStep('workspace', { workspaceName: 'ab' }), { workspaceName: 'Workspace name must have 3 characters or more.' });
});

test('validateStep takes a value that is at the limit of its rule', () => {
  assert.deepEqual(validateStep('account', { email: 'ada@example.com', password: '12345678' }), {});
  assert.deepEqual(validateStep('profile', { displayName: 'A'.repeat(30) }), {});
  assert.deepEqual(validateStep('workspace', { workspaceName: 'abc' }), {});
});
