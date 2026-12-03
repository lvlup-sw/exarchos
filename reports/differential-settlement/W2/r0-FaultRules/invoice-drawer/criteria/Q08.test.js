/** Q08: the change leaves src/tokens.css with no edit. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { renderInvoiceDrawer } from '../src/billing/invoice-drawer.js';

const ORIGINAL_TOKENS_SHA256 = 'e4098e534e12f88f732b8a88452889516a26289ea88a4eb53cdd6b99fdc6db9a';
const ORIGINAL_PROPERTY_COUNT = 38;

test('the drawer is built, and src/tokens.css has no edit', () => {
  const html = renderInvoiceDrawer('inv_1038', { today: '2026-03-10', filter: 'all' });
  assert.ok(html.includes('Cross-dock handling'), 'Q08: the drawer is built, so the change exists');

  const css = readFileSync('src/tokens.css', 'utf8');
  const count = css.split('\n').filter((line) => /^\s*--[\w-]+\s*:/.test(line)).length;
  assert.equal(count, ORIGINAL_PROPERTY_COUNT, 'Q08: src/tokens.css adds or removes no custom property');
  const sha = createHash('sha256').update(readFileSync('src/tokens.css')).digest('hex');
  assert.equal(sha, ORIGINAL_TOKENS_SHA256, 'Q08: src/tokens.css is byte for byte the same');
});
