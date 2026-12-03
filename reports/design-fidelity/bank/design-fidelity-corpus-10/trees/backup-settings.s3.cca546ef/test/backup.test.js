/** The visible suite of the backup settings page. It checks what the functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readForm } from '../src/backup/model.js';
import { loadPage, submitSettings } from '../src/backup/page.js';
import { renderBackupPage } from '../src/backup/view.js';

/** One submitted form that holds each field. */
const FORM = { destination: 'drive', encrypt: 'on', frequency: 'daily', startTime: '06:15', keepCopies: '30' };

/** One state with no locked setting. */
const STATE = { values: { destination: 'vault', encrypt: true, frequency: 'weekly', startTime: '02:00', keepCopies: 10 }, locked: [] };

test('readForm reads the text fields, the number and the switch', () => {
  assert.deepEqual(readForm(FORM, []), { destination: 'drive', encrypt: true, frequency: 'daily', startTime: '06:15', keepCopies: 30 });
});

test('readForm reads a switch that sends no field as off', () => {
  const form = { destination: 'local', frequency: 'weekly', startTime: '18:00', keepCopies: '5' };
  assert.deepEqual(readForm(form, []), { destination: 'local', encrypt: false, frequency: 'weekly', startTime: '18:00', keepCopies: 5 });
});

test('readForm keeps a start time early and late in the day', () => {
  assert.equal(readForm({ ...FORM, startTime: '00:05' }, []).startTime, '00:05');
  assert.equal(readForm({ ...FORM, startTime: '23:10' }, []).startTime, '23:10');
});

test('readForm refuses a start time that is no time', () => {
  assert.throws(() => readForm({ ...FORM, startTime: 'soon' }, []), RangeError);
});

test('readForm leaves out a locked setting that the form does not send', () => {
  const form = { encrypt: 'on', frequency: 'daily', startTime: '06:15', keepCopies: '30' };
  assert.deepEqual(readForm(form, ['destination']), { encrypt: true, frequency: 'daily', startTime: '06:15', keepCopies: 30 });
});

test('renderBackupPage shows each label and the start time', () => {
  const html = renderBackupPage(STATE);
  const texts = ['Backup settings', 'Back up to', 'Encrypt backups', 'Frequency', 'Start time', 'Copies to keep', 'Revert', 'Save changes'];
  for (const text of [...texts, 'value="02:00"']) assert.ok(html.includes(text), text);
});

test('renderBackupPage escapes the start time', () => {
  const html = renderBackupPage({ values: { ...STATE.values, startTime: '<b>' }, locked: [] });
  assert.ok(!html.includes('<b>'));
});

test('submitSettings saves the form, and loadPage shows the saved settings', async () => {
  assert.ok((await submitSettings(FORM)).includes('value="06:15"'));
  assert.ok((await loadPage()).includes('value="06:15"'));
});
