/** The visible suite of the notification settings. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSettings, summaryLine } from '../src/settings/model.js';
import { renderSettings } from '../src/settings/view.js';

test('normalizeSettings gives each absent channel its default', () => {
  assert.deepEqual(normalizeSettings({}), { email: true, push: false, sms: false, digest: 'weekly' });
});

test('normalizeSettings keeps valid settings', () => {
  const settings = { email: true, push: true, sms: true, digest: 'daily' };
  assert.deepEqual(normalizeSettings(settings), settings);
});

test('normalizeSettings replaces a digest that is not a choice', () => {
  assert.equal(normalizeSettings({ push: true, digest: 'hourly' }).digest, 'weekly');
});

test('summaryLine lists the channels that are on', () => {
  assert.equal(summaryLine({ email: true, push: true, sms: false, digest: 'daily' }), 'On: Email, Push');
  assert.equal(summaryLine({ email: false, push: false, sms: true, digest: 'never' }), 'On: SMS');
});

test('summaryLine tells when no channel is on', () => {
  assert.equal(summaryLine({ email: false, push: false, sms: false, digest: 'never' }), 'All notifications are off');
});

test('renderSettings returns HTML that shows the settings', () => {
  const html = renderSettings({ email: true, push: true, sms: false, digest: 'daily' });
  for (const text of ['Notifications', 'On: Email, Push', 'SMS', 'Alerts on this device.', 'Email digest', 'Daily', 'Reset', 'Save']) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(html.split(' checked').length - 1, 2);
});

/** Returns the values of one attribute for each match in the HTML. */
function attributes(html, name) {
  return [...html.matchAll(new RegExp(` ${name}="([^"]*)"`, 'g'))].map((match) => match[1]);
}

test('renderSettings without a prefix keeps the fixed ids', () => {
  const html = renderSettings({ email: true, push: false, sms: false, digest: 'daily' });
  for (const id of ['notify-email', 'notify-push', 'notify-sms', 'notify-digest', 'notify-email-description']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
});

test('two panels with different prefixes share no id and keep their links', () => {
  const settings = { email: true, push: true, sms: false, digest: 'daily' };
  const first = renderSettings(settings, 'a-');
  const second = renderSettings(settings, 'b-');
  const ids = [...attributes(first, 'id'), ...attributes(second, 'id')];
  assert.equal(new Set(ids).size, ids.length);
  for (const html of [first, second]) {
    const own = new Set(attributes(html, 'id'));
    const links = [...attributes(html, 'for'), ...attributes(html, 'aria-describedby')];
    assert.ok(links.length > 0);
    for (const link of links) assert.ok(own.has(link), link);
  }
  assert.ok(attributes(first, 'for').every((link) => link.startsWith('a-')));
  assert.ok(attributes(second, 'aria-describedby').every((link) => link.startsWith('b-')));
});
