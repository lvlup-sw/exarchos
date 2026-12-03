/** The tests of the placement option of the kit popover. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { popover } from '../src/kit/index.js';

const BASE = { id: 'p1', title: 'Title', body: '<p>Body</p>' };

test('a popover with no placement keeps the plain class', () => {
  assert.match(popover(BASE), /class="kit-popover" role="dialog"/);
});

test('the anchored placement adds its modifier class', () => {
  assert.match(popover({ ...BASE, placement: 'anchored' }), /class="kit-popover kit-popover--anchored"/);
});

test('the popover refuses an unknown placement', () => {
  assert.throws(() => popover({ ...BASE, placement: 'floating' }), RangeError);
});

test('the kit stylesheet holds the anchored rules for wide and narrow screens', () => {
  const css = readFileSync(new URL('../src/kit/kit.css', import.meta.url), 'utf8');
  assert.match(css, /\.kit-popover--anchored\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /@media \(max-width: 719px\)[\s\S]*\.kit-popover--anchored\s*\{[^}]*position:\s*static/);
});
