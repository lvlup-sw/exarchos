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

test('normalizeSettings turns the digest off when email is off', () => {
  assert.equal(normalizeSettings({ email: false, digest: 'daily' }).digest, 'never');
});
