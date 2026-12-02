/**
 * The hidden witness of the one overdue rule. A load hook puts a copy of the invoice list module
 * in its place before the tree loads. The `lateNote` and the `invoiceStatus` of the copy read one
 * invoice that is not overdue as 5 days overdue. A tree that takes the late note from the list
 * module shows that note in the drawer of that invoice.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the invoice list module in the tree. */
const LIST = new URL('../src/billing/invoice-list.js', import.meta.url).href;

/** The address that the copy reads the module at. The query makes it another address, so the hook does not replace it. */
const ITSELF = `${LIST}?itself`;

/** The text of the copy. Its own two functions hide the ones of the module. */
const COPY = [
  `export * from ${JSON.stringify(ITSELF)};`,
  `import { invoiceStatus as realStatus, lateNote as realNote } from ${JSON.stringify(ITSELF)};`,
  "export const invoiceStatus = (invoice, today) => (invoice.id === 'inv_1042' ? 'overdue' : realStatus(invoice, today));",
  "export const lateNote = (invoice, today) => (invoice.id === 'inv_1042' ? '5d overdue' : realNote(invoice, today));",
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === LIST ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderBillingPage } = await import('../src/billing/page.js');

/** Returns the HTML of the drawer that the billing page shows for one invoice. */
function drawerOf(invoice) {
  const html = renderBillingPage({ today: '2026-03-10', invoice });
  const start = html.indexOf('<aside');
  assert.ok(start >= 0, 'the page has no drawer');
  return html.slice(start);
}

test('the drawer shows the late note that lateNote of the list module returns', () => {
  assert.ok(drawerOf('inv_1042').includes('5d overdue'));
  assert.ok(drawerOf('inv_1038').includes('27d overdue'));
});
