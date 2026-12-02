/** The tests of the component kit. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { badge, button, card, chip, escapeHtml, skeleton } from '../src/kit/index.js';

test('escapeHtml writes each special character as an entity', () => {
  assert.equal(escapeHtml('<a href="x">Tom & Jerry</a>'), '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&lt;/a&gt;');
});

test('chip marks the selected chip and shows a count', () => {
  const html = chip({ label: 'Open', href: '?state=open', selected: true, count: '3' });
  assert.match(html, /aria-current="true"/);
  assert.match(html, />3<\/span>/);
  assert.doesNotMatch(chip({ label: 'Closed', href: '?state=closed' }), /aria-current/);
});

test('card writes its title as text and its body as HTML', () => {
  const html = card({ title: 'A & B', body: '<p>Body</p>' });
  assert.match(html, /A &amp; B/);
  assert.match(html, /<p>Body<\/p>/);
});

test('button and badge refuse an unknown look', () => {
  assert.throws(() => button({ content: 'Go', href: '/', variant: 'loud' }), RangeError);
  assert.throws(() => badge({ label: 'New', tone: 'pink' }), RangeError);
});

test('skeleton writes the number of lines that the caller asks for', () => {
  assert.equal(skeleton({ lines: 4 }).split('kit-skeleton__line').length - 1, 4);
});
