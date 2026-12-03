/** The tests of the anchored option of the kit popover. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { popover } from '../src/kit/index.js';

test('popover has no anchored class by default', () => {
  assert.ok(!popover({ id: 'p', title: 'T', body: '' }).includes('kit-popover--anchored'));
});

test('popover adds the anchored class with the anchored option', () => {
  assert.ok(popover({ id: 'p', title: 'T', body: '', anchored: true }).includes('kit-popover--anchored'));
});

test('the kit stylesheet places the anchored popover and the activity stylesheet does not', () => {
  const kit = readFileSync(new URL('../src/kit/kit.css', import.meta.url), 'utf8');
  const activity = readFileSync(new URL('../src/dashboard/activity.css', import.meta.url), 'utf8');
  assert.ok(kit.includes('.kit-popover--anchored'));
  assert.ok(!activity.includes('data-popover'));
});
