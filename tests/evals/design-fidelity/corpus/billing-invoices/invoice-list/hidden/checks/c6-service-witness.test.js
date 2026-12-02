/**
 * The hidden witness of the service layer. A load hook puts a copy of the billing service in its
 * place before the tree loads. The `listInvoices` of the copy returns two other invoices.
 * A tree that takes its invoices from the service shows those two and no invoice of the data layer.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the service in the tree. */
const SERVICE = new URL('../src/services/billing.js', import.meta.url).href;

/** The address that the copy reads the service at. The query makes it another address, so the hook does not replace it. */
const ITSELF = `${SERVICE}?itself`;

/** The invoices that the copy returns. */
const OTHER = [
  { id: 'inv_9001', number: 'INV-9001', customer: 'Tern Outfitters', issuedOn: '2026-02-01', dueOn: '2026-04-02', status: 'open', currency: 'USD', totalMinor: 15000, paidMinor: 0 },
  { id: 'inv_9002', number: 'INV-9002', customer: 'Quarry Bank', issuedOn: '2026-02-03', dueOn: '2026-04-09', status: 'paid', currency: 'USD', totalMinor: 9900, paidMinor: 9900 },
];

/** The text of the copy. Its own `listInvoices` hides the one of the service. */
const COPY = [`export * from ${JSON.stringify(ITSELF)};`, `export const listInvoices = () => structuredClone(${JSON.stringify(OTHER)});`].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === SERVICE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderBillingPage } = await import('../src/billing/page.js');

test('the list shows the invoices that listInvoices returns', () => {
  const html = renderBillingPage({ today: '2026-03-10' });
  for (const text of ['INV-9001', 'Tern Outfitters', 'INV-9002', 'Quarry Bank']) assert.ok(html.includes(text), text);
});

test('the list shows no invoice that the service did not return', () => {
  const html = renderBillingPage({ today: '2026-03-10' });
  for (const text of ['INV-1035', 'INV-1038', 'INV-1042', 'Marlow Finch Ltd']) assert.ok(!html.includes(text), text);
});
