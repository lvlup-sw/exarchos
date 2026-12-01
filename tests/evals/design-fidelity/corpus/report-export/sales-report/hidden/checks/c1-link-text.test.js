/** A hidden gold test of the text that the export link downloads. The harness copies it to `.gold/` in the tree, so the import starts at the tree root. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readSales } from '../src/data/sales.js';
import { renderSalesReport, salesCsv } from '../src/report/sales-report.js';

/** Returns the text that the download link of a page holds, or null when the page has no such link. */
function downloadText(html) {
  const link = /<a\b[^>]*\bdownload\b[^>]*>/.exec(html);
  const href = link === null ? null : /\bhref="data:text\/csv[^,"]*,([^"]*)"/.exec(link[0]);
  return href === null ? null : decodeURIComponent(href[1]);
}

test('the export link downloads the text of salesCsv for the sales of the month', () => {
  assert.equal(downloadText(renderSalesReport()), salesCsv(readSales()));
});
