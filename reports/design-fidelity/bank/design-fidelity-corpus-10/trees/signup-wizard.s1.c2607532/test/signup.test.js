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

test('validateStep shows a server error on its own, as the server gave it', () => {
  assert.deepEqual(validateStep('account', ACCOUNT, { email: 'Taken.' }), { email: 'Taken.' });
});

test('validateStep lets the rule error win over a server error on the same field', () => {
  const errors = validateStep('account', { email: 'bad', password: 'correct horse' }, { email: 'Taken.' });
  assert.deepEqual(errors, { email: 'Email address must be a valid email address.' });
});

test('validateStep ignores a server error for a field of another step', () => {
  assert.deepEqual(validateStep('account', ACCOUNT, { displayName: 'Nope.' }), {});
  assert.equal(nextStep('account', ACCOUNT, { displayName: 'Nope.' }), 'profile');
});

test('a server error blocks nextStep and shows like a rule error only after Continue', () => {
  assert.equal(nextStep('account', ACCOUNT, { email: 'Taken.' }), 'account');
  const shown = renderWizard({ step: 'account', values: ACCOUNT, submitted: true, serverErrors: { email: 'Taken.' } });
  assert.ok(shown.includes('aria-invalid="true" aria-describedby="signup-email-error"'));
  assert.ok(shown.includes('<p class="wizard__error" id="signup-email-error">Taken.</p>'));
  const hidden = renderWizard({ step: 'account', values: ACCOUNT, submitted: false, serverErrors: { email: 'Taken.' } });
  assert.ok(!hidden.includes('Taken.'));
  assert.ok(!hidden.includes('aria-invalid'));
});
