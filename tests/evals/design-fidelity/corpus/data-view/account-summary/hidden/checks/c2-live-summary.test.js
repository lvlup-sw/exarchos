/**
 * A hidden gold test of the source of the panel values. The harness copies it to `.gold/` in the tree.
 * The test copies the tree to a temp directory and writes another account in the store layer of the copy.
 * The panel of the copy must then show that account.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';

/** The root of the tree under test. */
const TREE = path.resolve(import.meta.dirname, '..');

/** The directory names that the copy leaves out. */
const SKIPPED = ['.gold', '.git', 'node_modules'];

/** A store layer with another account: another name, plan, balance, payment and invoice day. */
const OTHER_STORE = `
const ACCOUNT = {
  name: 'Globex Works',
  plan: 'Starter',
  currency: 'USD',
  entries: [
    { kind: 'invoice', amountMinor: 12000, at: '2026-05-01T00:00:00Z' },
    { kind: 'payment', amountMinor: 2500, at: '2026-05-10T08:00:00Z' },
  ],
  nextInvoiceAt: '2026-06-15T00:00:00Z',
};

export function readAccount() {
  return structuredClone(ACCOUNT);
}
`;

const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-live-summary-'));

/** Returns the HTML of the panel of a copy of the tree whose store layer holds the other account. */
async function renderWithOtherStore() {
  fs.cpSync(TREE, copy, { recursive: true, filter: (source) => !SKIPPED.includes(path.basename(source)) });
  fs.writeFileSync(path.join(copy, 'src/store/account.js'), OTHER_STORE);
  const panel = await import(pathToFileURL(path.join(copy, 'src/ui/summary-panel.js')).href);
  return panel.renderSummaryPanel();
}

after(() => {
  fs.rmSync(copy, { recursive: true, force: true });
});

test('renderSummaryPanel shows the account that the domain layer gives', async () => {
  const html = await renderWithOtherStore();
  for (const text of ['Globex Works', 'Starter plan', '$95.00', '$25.00', '10 May 2026', '15 Jun 2026']) {
    assert.ok(html.includes(text), text);
  }
  for (const text of ['Northwind Traders', 'Business plan', '$1,284.50', '$48.99', '2 Mar 2026', '1 Apr 2026']) {
    assert.ok(!html.includes(text), text);
  }
});
