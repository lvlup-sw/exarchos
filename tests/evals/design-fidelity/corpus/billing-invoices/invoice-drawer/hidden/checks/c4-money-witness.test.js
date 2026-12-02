/**
 * The hidden witness of the money package. A load hook puts a copy of the package in its place
 * before the tree loads. The `formatMoney` of the copy puts a mark around the text of the package,
 * and its `percentOf` adds 1000 minor units. A tree that takes each amount and the tax from the
 * package shows each amount inside the mark and shows the larger tax.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the package in the tree. */
const PACKAGE = new URL('../packages/money/index.js', import.meta.url).href;

/** The address that the copy reads the package at. The query makes it another address, so the hook does not replace it. */
const ITSELF = `${PACKAGE}?itself`;

/** The text of the copy. Its own two functions hide the ones of the package. */
const COPY = [
  `export * from ${JSON.stringify(ITSELF)};`,
  `import { formatMoney as realFormat, percentOf as realShare } from ${JSON.stringify(ITSELF)};`,
  'export const formatMoney = (...given) => `[[${realFormat(...given)}]]`;',
  'export const percentOf = (...given) => realShare(...given) + 1000;',
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === PACKAGE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { invoiceTotals } = await import('../src/billing/invoice-drawer.js');
const { renderBillingPage } = await import('../src/billing/page.js');
const { getInvoice } = await import('../src/services/billing.js');

test('each amount of the drawer is the text that formatMoney returns', () => {
  const html = renderBillingPage({ today: '2026-03-10', invoice: 'inv_1038' });
  for (const amount of ['$160.00', '$39.50', '$513.50', '$1,153.50']) assert.ok(html.includes(`[[${amount}]]`), amount);
  const rest = html.replaceAll(/\[\[[^\]]*\]\]/g, '');
  assert.doesNotMatch(rest, /[$€¥]\s?\d|\d\.\d\d(?!\d|%)/);
});

test('the tax of the drawer is the amount that percentOf returns', () => {
  const tax = invoiceTotals(getInvoice('inv_1038')).taxMinor;
  assert.ok(tax >= 9516 + 1000, `the tax is ${tax}`);
  assert.equal((tax - 9516) % 1000, 0);
});
