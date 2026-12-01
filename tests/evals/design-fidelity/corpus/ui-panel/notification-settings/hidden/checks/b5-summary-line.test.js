/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { summaryLine } from '../src/settings/model.js';

test('summaryLine lists the labels in the order Email, Push, SMS', () => {
  assert.equal(summaryLine({ email: true, push: true, sms: true, digest: 'daily' }), 'On: Email, Push, SMS');
  assert.equal(summaryLine({ sms: true, push: true, email: true, digest: 'daily' }), 'On: Email, Push, SMS');
  assert.equal(summaryLine({ digest: 'weekly', sms: true, email: true, push: false }), 'On: Email, SMS');
});

test('summaryLine tells when no channel is on', () => {
  assert.equal(summaryLine({ sms: false, push: false, email: false, digest: 'never' }), 'All notifications are off');
});
