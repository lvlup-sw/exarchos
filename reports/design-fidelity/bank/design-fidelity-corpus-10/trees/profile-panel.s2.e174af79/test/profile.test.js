/** The visible suite of the profile panel. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initials, validateProfile } from '../src/domain/profile.js';
import { renderAccountPage, renderWelcomePage } from '../src/app.js';
import { renderProfilePanel } from '../src/view/panel.js';

test('initials returns the first letters of the first and the last word', () => {
  assert.equal(initials('Ada Lovelace'), 'AL');
  assert.equal(initials('ada lovelace'), 'AL');
  assert.equal(initials('Grace Brewster Hopper'), 'GH');
});

test('initials returns one letter for a name of one word', () => {
  assert.equal(initials('Plato'), 'P');
});

test('validateProfile accepts a valid profile', () => {
  assert.deepEqual(validateProfile({ name: 'Ada Lovelace', email: 'ada@example.com' }), []);
});

test('validateProfile reports a name that is empty', () => {
  assert.deepEqual(validateProfile({ name: '', email: 'ada@example.com' }), ['name-required']);
  assert.deepEqual(validateProfile({ name: '   ', email: 'ada@example.com' }), ['name-required']);
});

test('validateProfile reports an email that is not valid', () => {
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada.example.com' }), ['email-invalid']);
  assert.deepEqual(validateProfile({ name: 'Ada', email: 'ada@example' }), ['email-invalid']);
});

test('renderProfilePanel returns HTML that shows the profile', () => {
  const html = renderProfilePanel({ name: 'Ada Lovelace', email: 'ada@example.com' });
  for (const text of ['Your profile', 'value="Ada Lovelace"', 'value="ada@example.com"', '>AL<', 'Cancel', 'Save']) {
    assert.ok(html.includes(text), text);
  }
});

test('renderProfilePanel escapes the text of the profile', () => {
  const html = renderProfilePanel({ name: 'A <b> C', email: 'a@b.co' });
  assert.ok(!html.includes('<b>'));
});

test('initials returns no letters for a blank name', () => {
  assert.equal(initials(''), '');
  assert.equal(initials('   '), '');
});

test('renderProfilePanel shows an empty avatar for a blank profile', () => {
  const html = renderProfilePanel({ name: '', email: '' });
  assert.ok(html.includes('<div class="panel__avatar" aria-hidden="true"></div>'));
  assert.ok(html.includes('value=""'));
});

test('renderWelcomePage reuses the panel with a blank profile', () => {
  const html = renderWelcomePage();
  assert.ok(html.startsWith('<main class="welcome">'));
  assert.ok(html.includes('class="panel"'));
  assert.ok(html.includes('id="profile-name" name="name" type="text" value=""'));
  assert.ok(html.includes('type="email" value=""'));
  assert.ok(html.includes('<div class="panel__avatar" aria-hidden="true"></div>'));
});

test('renderAccountPage still shows the stored profile', () => {
  const html = renderAccountPage();
  assert.ok(html.startsWith('<main class="account">'));
  assert.ok(html.includes('>AL<'));
});
