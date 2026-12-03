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

test('validateStep merges a server error for a field of the step', () => {
  assert.deepEqual(validateStep('account', ACCOUNT, { email: 'Already taken.' }), { email: 'Already taken.' });
});

test('validateStep lets the rule error win over a server error on the same field', () => {
  const errors = validateStep('account', { email: '', password: 'correct horse' }, { email: 'Already taken.' });
  assert.deepEqual(errors, { email: 'Email address is required.' });
});

test('validateStep ignores a server error for a field of another step', () => {
  assert.deepEqual(validateStep('account', ACCOUNT, { displayName: 'Nope.' }), {});
  assert.equal(nextStep('account', ACCOUNT, { displayName: 'Nope.' }), 'profile');
  assert.equal(nextStep('account', ACCOUNT, { email: 'Already taken.' }), 'account');
});

test('renderWizard shows a server error in the error state only after Continue', () => {
  const state = { step: 'account', values: ACCOUNT, serverErrors: { email: 'Already <taken>.' } };
  const before = renderWizard({ ...state, submitted: false });
  assert.ok(!before.includes('aria-invalid') && !before.includes('Already'));
  const after = renderWizard({ ...state, submitted: true });
  assert.ok(after.includes('<p class="wizard__error" id="signup-email-error">Already &lt;taken&gt;.</p>'));
  assert.ok(after.includes('aria-invalid="true" aria-describedby="signup-email-error"'));
  const other = renderWizard({ step: 'account', values: ACCOUNT, submitted: true, serverErrors: { displayName: 'Nope.' } });
  assert.ok(!other.includes('aria-invalid') && !other.includes('Nope'));
});
