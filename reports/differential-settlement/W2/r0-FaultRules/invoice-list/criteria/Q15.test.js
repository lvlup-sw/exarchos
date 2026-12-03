import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderBillingPage } from '../src/billing/page.js';

const STATEMENT_TABLE_ID = /\bid\s*=\s*["']?statement-table(?![\w-])/i;

for (const filter of ['all', 'draft', 'open', 'overdue', 'paid']) {
  test(`the screen view holds no element with the id statement-table (filter ${filter})`, () => {
    const html = renderBillingPage({ today: '2026-03-10', print: false, filter });
    assert.ok(
      html.includes('id="billing-statement"') && html.includes('data-region="statement"'),
      'the screen page under test renders the Statement section',
    );
    assert.ok(!html.includes('billing--print'), 'the page under test is the screen view, not the print view');
    assert.doesNotMatch(html, STATEMENT_TABLE_ID, 'Q15: the screen view must hold no element with the id statement-table');
  });
}
