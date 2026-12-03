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

test('a server error shows on its own after Continue', () => {
  const serverErrors = { email: 'An account with this email already exists.' };
  assert.deepEqual(validateStep('account', ACCOUNT, serverErrors), serverErrors);
  assert.equal(nextStep('account', ACCOUNT, serverErrors), 'account');
  const html = renderWizard({ step: 'account', values: ACCOUNT, submitted: true, serverErrors });
  assert.ok(html.includes('<p class="wizard__error" id="signup-email-error">An account with this email already exists.</p>'));
  assert.ok(html.includes('aria-invalid="true" aria-describedby="signup-email-error"'));
  assert.ok(!renderWizard({ step: 'account', values: ACCOUNT, submitted: false, serverErrors }).includes('already exists'));
});

test('a rule error wins over a server error on the same field', () => {
  const serverErrors = { email: 'An account with this email already exists.' };
  const errors = validateStep('account', { email: 'nope', password: 'correct horse' }, serverErrors);
  assert.deepEqual(errors, { email: 'Email address must be a valid email address.' });
});

test('a server error for a field of another step is ignored', () => {
  const serverErrors = { displayName: 'Taken.' };
  assert.deepEqual(validateStep('account', ACCOUNT, serverErrors), {});
  assert.equal(nextStep('account', ACCOUNT, serverErrors), 'profile');
  assert.ok(!renderWizard({ step: 'account', values: ACCOUNT, submitted: true, serverErrors }).includes('Taken.'));
});
