/** A hidden gold test. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { nextStep } from '../src/signup/flow.js';

test('nextStep stays on a step that has an error', () => {
  assert.equal(nextStep('account', { email: 'ada@example.com' }), 'account');
  assert.equal(nextStep('profile', {}), 'profile');
  assert.equal(nextStep('workspace', { workspaceName: '  ' }), 'workspace');
});

test('nextStep leaves a step that has no error', () => {
  assert.equal(nextStep('account', { email: 'ada@example.com', password: 'correct horse' }), 'profile');
  assert.equal(nextStep('workspace', { workspaceName: 'abc' }), 'done');
});
