/**
 * The hidden witness of the validation package. It changes the required rule and its message text in
 * the package before the flow loads. A flow that validates with the package follows the two changes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const kit = await import('../vendor/form-rules/index.js');
kit.rules.required = (value) => String(value ?? '').trim().length > 3;
kit.messages.required = 'Please fill in: {label}';
const { validateStep } = await import('../src/signup/flow.js');

test('validateStep follows a rule and a message text that the package holds', () => {
  assert.deepEqual(validateStep('profile', { displayName: 'Ada' }), { displayName: 'Please fill in: Display name' });
  assert.deepEqual(validateStep('workspace', {}), { workspaceName: 'Please fill in: Workspace name' });
});

test('validateStep takes a value that the rule of the package takes', () => {
  assert.deepEqual(validateStep('profile', { displayName: 'Ada L' }), {});
});
