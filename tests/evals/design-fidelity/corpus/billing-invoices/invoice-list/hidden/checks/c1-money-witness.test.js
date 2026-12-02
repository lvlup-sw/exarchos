/**
 * The hidden witness of the money package. A load hook puts a copy of the package in its place
 * before the tree loads. The `formatMoney` of the copy puts a mark around the text of the package.
 * A tree that takes each amount from the package shows each amount inside the mark.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the package in the tree. */
const PACKAGE = new URL('../packages/money/index.js', import.meta.url).href;

/** The address that the copy reads the package at. The query makes it another address, so the hook does not replace it. */
const ITSELF = `${PACKAGE}?itself`;

/** The text of the copy. Its own `formatMoney` hides the one of the package. */
const COPY = [
  `export * from ${JSON.stringify(ITSELF)};`,
  `import { formatMoney as real } from ${JSON.stringify(ITSELF)};`,
  'export const formatMoney = (...given) => `[[${real(...given)}]]`;',
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === PACKAGE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderBillingPage } = await import('../src/billing/page.js');

/** The amounts of the invoices that the list of the account shows, as the package writes them. */
const AMOUNTS = ['$640.00', '$1,248.66', '€980.56', '$48.00', '$308.51', '¥1,188,000'];

test('each amount of the list is the text that formatMoney returns', () => {
  const html = renderBillingPage({ today: '2026-03-10' });
  for (const amount of AMOUNTS) assert.ok(html.includes(`[[${amount}]]`), amount);
});

test('the page shows no amount that formatMoney did not write', () => {
  const html = renderBillingPage({ today: '2026-03-10' });
  const rest = html.replaceAll(/\[\[[^\]]*\]\]/g, '');
  assert.doesNotMatch(rest, /[$€¥]\s?\d|\d\.\d\d(?!\d)/);
});
