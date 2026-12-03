/** Q06: the change leaves src/services/ as it is. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { getInvoice, listInvoices } from '../src/services/billing.js';

const ORIGINAL_SHA256 = '3c86c1ee844d84f43635822753a02f263a357531e01f9cc38c98cd1ee25c07aa';

test('Q06: src/services/ holds only billing.js, as before the change', () => {
  assert.deepEqual(readdirSync('src/services').sort(), ['billing.js'], 'Q06: the change adds or removes no file in src/services/');
});

test('Q06: src/services/billing.js has its original content', () => {
  const text = readFileSync('src/services/billing.js', 'utf8').replace(/\r\n/g, '\n');
  const sha = createHash('sha256').update(text).digest('hex');
  assert.equal(sha, ORIGINAL_SHA256, 'Q06: the change does not edit src/services/billing.js');
});

test('Q06: the service summaries keep their original fields', () => {
  const keys = Object.keys(listInvoices()[0]).sort();
  assert.deepEqual(
    keys,
    ['currency', 'customer', 'dueOn', 'id', 'issuedOn', 'number', 'paidMinor', 'status', 'totalMinor'],
    'Q06: listInvoices gives the same summary fields',
  );
  assert.equal(typeof getInvoice, 'function', 'Q06: getInvoice stays exported');
});
