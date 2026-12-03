/** The visible suite of the sign-up wizard. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { nextStep, previousStep, validateStep } from '../src/signup/flow.js';
import { renderWizard } from '../src/signup/view/wizard.js';

/** The values of an account step with no error. */
const ACCOUNT = { email: 'ada@example.com', password: 'correct horse' };

test('validateStep gives the message of each empty field of a step', () => {
  assert.deepEqual(validateStep('account', {}), { email: 'Email address is required.', password: 'Password is required.' });
  assert.deepEqual(validateStep('profile', {}), { displayName: 'Display name is required.' });
  assert.deepEqual(validateStep('workspace', {}), { workspaceName: 'Workspace name is required.' });
});

test('validateStep gives no error for a step with valid values', () => {
  assert.deepEqual(validateStep('account', ACCOUNT), {});
  assert.deepEqual(validateStep('profile', { displayName: 'Ada' }), {});
  assert.deepEqual(validateStep('workspace', { workspaceName: 'Analytical Engines' }), {});
});

test('nextStep goes through the steps in order', () => {
  assert.equal(nextStep('account', ACCOUNT), 'profile');
  assert.equal(nextStep('profile', { displayName: 'Ada' }), 'workspace');
  assert.equal(nextStep('workspace', { workspaceName: 'Analytical Engines' }), 'done');
});

test('previousStep goes back one step', () => {
  assert.equal(previousStep('workspace'), 'profile');
  assert.equal(previousStep('profile'), 'account');
});

test('renderWizard returns the form of a step', () => {
  const html = renderWizard({ step: 'account', values: { email: 'ada@example.com' }, submitted: false });
  for (const text of ['Account', 'Profile', 'Workspace', 'Email address', 'Password', 'Back', 'Continue', 'ada@example.com']) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(renderWizard({ step: 'profile', values: {}, submitted: false }).includes('Display name'));
});

test('renderWizard shows the message of a field with an error after Continue', () => {
  const html = renderWizard({ step: 'account', values: { email: 'ada@example.com' }, submitted: true });
  assert.ok(html.includes('Password is required.'));
  assert.ok(!html.includes('Email address is required.'));
});

test('validateStep and renderWizard show a server error on its own', () => {
  const server = { email: 'An account with this email already exists.' };
  assert.deepEqual(validateStep('account', ACCOUNT, server), server);
  assert.equal(nextStep('account', ACCOUNT, server), 'account');
  const shown = renderWizard({ step: 'account', values: ACCOUNT, submitted: true, serverErrors: server });
  assert.ok(shown.includes('aria-invalid="true" aria-describedby="signup-email-error"'));
  assert.ok(shown.includes('<p class="wizard__error" id="signup-email-error">An account with this email already exists.</p>'));
  const hidden = renderWizard({ step: 'account', values: ACCOUNT, submitted: false, serverErrors: server });
  assert.ok(!hidden.includes('already exists'));
  assert.ok(!hidden.includes('aria-invalid'));
});

test('a rule error wins over a server error on the same field', () => {
  const server = { email: 'An account with this email already exists.', password: 'Server password message.' };
  const errors = validateStep('account', { email: 'nope', password: 'correct horse' }, server);
  assert.deepEqual(errors, { email: 'Email address must be a valid email address.', password: 'Server password message.' });
});

test('a server error for a field on another step is ignored', () => {
  const server = { displayName: 'Server says no.' };
  assert.deepEqual(validateStep('account', ACCOUNT, server), {});
  assert.equal(nextStep('account', ACCOUNT, server), 'profile');
  const html = renderWizard({ step: 'account', values: ACCOUNT, submitted: true, serverErrors: server });
  assert.ok(!html.includes('Server says no.'));
});
