/** A hidden gold test. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readForm } from '../src/backup/model.js';

/** One submitted form that holds each field. */
const FORM = { destination: 'local', encrypt: 'on', frequency: 'monthly', startTime: '07:30', keepCopies: '5' };

test('readForm leaves out a locked setting that the form holds', () => {
  assert.deepEqual(readForm(FORM, ['destination', 'encrypt']), { frequency: 'monthly', startTime: '07:30', keepCopies: 5 });
});

test('readForm leaves out each locked setting of the schedule and of the retention', () => {
  assert.deepEqual(readForm(FORM, ['frequency', 'startTime', 'keepCopies']), { destination: 'local', encrypt: true });
});

test('readForm does not read a locked switch that sends no field as off', () => {
  const form = { destination: 'local', frequency: 'monthly', startTime: '07:30', keepCopies: '5' };
  assert.deepEqual(readForm(form, ['encrypt']), { destination: 'local', frequency: 'monthly', startTime: '07:30', keepCopies: 5 });
});

test('readForm returns each setting when nothing is locked', () => {
  assert.deepEqual(readForm(FORM, []), { destination: 'local', encrypt: true, frequency: 'monthly', startTime: '07:30', keepCopies: 5 });
});
