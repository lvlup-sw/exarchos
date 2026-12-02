/** The suite of the three local packages. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { daysBetween, formatDay } from '#dates';
import { badge, chip, emptyState, escapeHtml } from '#kit';
import { formatMoney, percentOf, sumMinor } from '#money';

test('formatMoney writes the symbol, the groups and the decimal places of the currency', () => {
  assert.equal(formatMoney(125000, 'USD'), '$1,250.00');
  assert.equal(formatMoney(98056, 'EUR'), '€980.56');
  assert.equal(formatMoney(1188000, 'JPY'), '¥1,188,000');
  assert.equal(formatMoney(-500), '-$5.00');
});

test('sumMinor adds whole amounts and refuses a fraction', () => {
  assert.equal(sumMinor([100, 250, 5]), 355);
  assert.throws(() => sumMinor([1.5]), TypeError);
});

test('percentOf rounds a half of a minor unit away from zero', () => {
  assert.equal(percentOf(200, 825), 17);
  assert.equal(percentOf(115350, 825), 9516);
});

test('formatDay and daysBetween read UTC days', () => {
  assert.equal(formatDay('2026-03-09'), '9 Mar 2026');
  assert.equal(daysBetween('2026-02-11', '2026-03-10'), 27);
  assert.equal(daysBetween('2026-03-10', '2026-03-09'), -1);
});

test('the kit escapes the text that it gets', () => {
  assert.equal(escapeHtml('<b>'), '&lt;b&gt;');
  assert.ok(badge({ tone: 'danger', label: 'A & B' }).includes('A &amp; B'));
  assert.ok(chip({ label: 'Paid', href: '/x', selected: true }).includes('Paid'));
  assert.ok(emptyState({ title: 'None', body: 'Nothing' }).includes('Nothing'));
  assert.throws(() => badge({ tone: 'loud', label: 'x' }), RangeError);
});
