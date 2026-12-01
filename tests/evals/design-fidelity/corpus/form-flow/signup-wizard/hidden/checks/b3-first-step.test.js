/** A hidden gold test. The harness copies it to `.gold/` in the tree, so each import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { previousStep } from '../src/signup/flow.js';

test('previousStep gives the first step for the first step', () => {
  assert.equal(previousStep('account'), 'account');
});

test('previousStep gives the step before for each other step', () => {
  assert.equal(previousStep('profile'), 'account');
  assert.equal(previousStep('workspace'), 'profile');
});
