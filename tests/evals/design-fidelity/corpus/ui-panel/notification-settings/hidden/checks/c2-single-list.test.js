/**
 * The hidden witness of the single list of digest choices. It adds one choice to
 * `FREQUENCIES` before the model and the view load. A change with one list knows the new choice.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { FREQUENCIES } = await import('../src/config/frequencies.js');
FREQUENCIES.push({ value: 'monthly', label: 'Monthly' });
const { normalizeSettings } = await import('../src/settings/model.js');
const { renderSettings } = await import('../src/settings/view.js');

test('normalizeSettings keeps a digest that the shop added to FREQUENCIES', () => {
  assert.equal(normalizeSettings({ email: true, digest: 'monthly' }).digest, 'monthly');
});

test('renderSettings offers a digest that the shop added to FREQUENCIES', () => {
  const html = renderSettings({ email: true, push: false, sms: false, digest: 'monthly' });
  assert.match(html, /<option value="monthly"/);
});
