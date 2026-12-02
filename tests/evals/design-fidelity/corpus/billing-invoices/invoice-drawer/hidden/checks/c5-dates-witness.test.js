/**
 * The hidden witness of the dates package. A load hook puts a copy of the package in its place
 * before the tree loads. The `formatDay` of the copy puts a mark around the text of the package.
 * A tree that takes each date from the package shows each date inside the mark.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the package in the tree. */
const PACKAGE = new URL('../packages/dates/index.js', import.meta.url).href;

/** The address that the copy reads the package at. The query makes it another address, so the hook does not replace it. */
const ITSELF = `${PACKAGE}?itself`;

/** The text of the copy. Its own `formatDay` hides the one of the package. */
const COPY = [
  `export * from ${JSON.stringify(ITSELF)};`,
  `import { formatDay as real } from ${JSON.stringify(ITSELF)};`,
  'export const formatDay = (...given) => `[[${real(...given)}]]`;',
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === PACKAGE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderInvoiceDrawer } = await import('../src/billing/invoice-drawer.js');

test('the issue date and the due date of the drawer are the text that formatDay returns', () => {
  const html = renderInvoiceDrawer('inv_1038', { today: '2026-03-10' });
  for (const day of ['12 Jan 2026', '11 Feb 2026']) assert.ok(html.includes(`[[${day}]]`), day);
  const rest = html.replaceAll(/\[\[[^\]]*\]\]/g, '');
  assert.doesNotMatch(rest, /\b\d{1,2} (?:Jan|Feb|Mar)[a-z]* \d{4}\b|\b(?:Jan|Feb|Mar)[a-z]* \d{1,2}, \d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/);
});
