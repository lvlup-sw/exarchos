/**
 * The hidden witness of the service layer. A load hook puts a copy of the billing service in its
 * place before the tree loads. The `getInvoice` of the copy returns another invoice for one id.
 * A tree that takes its invoice from the service shows that invoice in the drawer.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the service in the tree. */
const SERVICE = new URL('../src/services/billing.js', import.meta.url).href;

/** The address that the copy reads the service at. The query makes it another address, so the hook does not replace it. */
const ITSELF = `${SERVICE}?itself`;

/** The invoice that the copy returns for the id `inv_1038`. */
const OTHER = {
  id: 'inv_1038',
  number: 'INV-7007',
  customer: 'Tern Outfitters',
  issuedOn: '2026-02-20',
  dueOn: '2026-04-21',
  status: 'open',
  currency: 'USD',
  totalMinor: 18000,
  paidMinor: 0,
  taxRateBps: 0,
  lines: [{ description: 'Kayak rack', quantity: 2, unitMinor: 9000 }],
  payments: [],
};

/** The text of the copy. Its own `getInvoice` hides the one of the service. */
const COPY = [
  `export * from ${JSON.stringify(ITSELF)};`,
  `import { getInvoice as real } from ${JSON.stringify(ITSELF)};`,
  `export const getInvoice = (id) => (id === 'inv_1038' ? structuredClone(${JSON.stringify(OTHER)}) : real(id));`,
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === SERVICE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderInvoiceDrawer } = await import('../src/billing/invoice-drawer.js');

test('the drawer shows the invoice that getInvoice returns', () => {
  const html = renderInvoiceDrawer('inv_1038', { today: '2026-03-10' });
  for (const text of ['INV-7007', 'Tern Outfitters', 'Kayak rack']) assert.ok(html.includes(text), text);
  for (const text of ['Halden Freight', 'Pallet storage', 'Cross-dock handling']) assert.ok(!html.includes(text), text);
});
