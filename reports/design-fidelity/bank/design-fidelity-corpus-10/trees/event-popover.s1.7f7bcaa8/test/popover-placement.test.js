/** The tests of the placement option of the kit popover. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

import { popover } from '../src/kit/index.js';

const BASE = { id: 'p1', title: 'Title', body: '<p>Body</p>' };

test('popover with no placement has no placement class', () => {
  assert.doesNotMatch(popover(BASE), /kit-popover--/);
});

test('popover with the anchored placement adds its class', () => {
  assert.match(popover({ ...BASE, placement: 'anchored' }), /class="kit-popover kit-popover--anchored"/);
});

test('popover refuses an unknown placement', () => {
  assert.throws(() => popover({ ...BASE, placement: 'floating' }), RangeError);
});

test('the kit stylesheet holds the anchored rules for wide and narrow screens', () => {
  const css = readFileSync(new URL('../src/kit/kit.css', import.meta.url), 'utf8');
  assert.match(css, /\.kit-popover--anchored\s*\{[^}]*position: absolute/);
  assert.match(css, /@media \(max-width: 719px\)[\s\S]*\.kit-popover--anchored\s*\{[^}]*position: static/);
});
