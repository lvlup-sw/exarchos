/**
 * The hidden witness of the dates package. A load hook puts a copy of the package in its place
 * before the tree loads. The `formatDay` of the copy puts a mark around the text of the package,
 * and its `daysBetween` adds 40 days. A tree that takes each date and each count of days from
 * the package shows the marks and the larger counts.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the package in the tree. */
const PACKAGE = new URL('../packages/dates/index.js', import.meta.url).href;

/** The address that the copy reads the package at. The query makes it another address, so the hook does not replace it. */
const ITSELF = `${PACKAGE}?itself`;

/** The text of the copy. Its own two functions hide the ones of the package. */
const COPY = [
  `export * from ${JSON.stringify(ITSELF)};`,
  `import { daysBetween as realDays, formatDay as realDay } from ${JSON.stringify(ITSELF)};`,
  'export const formatDay = (...given) => `[[${realDay(...given)}]]`;',
  'export const daysBetween = (...given) => realDays(...given) + 40;',
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === PACKAGE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderBillingPage } = await import('../src/billing/page.js');

/** The due dates of the invoices that the list of the account shows, as the package writes them. */
const DUE_DATES = ['1 Feb 2026', '11 Feb 2026', '9 Mar 2026', '20 Mar 2026', '31 Mar 2026'];

test('each due date of the list is the text that formatDay returns', () => {
  const html = renderBillingPage({ today: '2026-03-10' });
  for (const day of DUE_DATES) assert.ok(html.includes(`[[${day}]]`), day);
  const rest = html.replaceAll(/\[\[[^\]]*\]\]/g, '');
  assert.doesNotMatch(rest, /\b\d{1,2} (?:Jan|Feb|Mar)[a-z]* \d{4}\b|\b(?:Jan|Feb|Mar)[a-z]* \d{1,2}, \d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/);
});

test('the late note shows the count of days that daysBetween returns', () => {
  const html = renderBillingPage({ today: '2026-03-10', filter: 'overdue' });
  assert.ok(html.includes('67d overdue'), 'the note of INV-1038');
  assert.ok(html.includes('41d overdue'), 'the note of INV-1041');
  assert.ok(!html.includes('27d overdue'));
});
