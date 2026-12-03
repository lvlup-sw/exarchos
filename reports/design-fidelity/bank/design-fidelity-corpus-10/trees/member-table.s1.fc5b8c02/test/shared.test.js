/** The suite of the shared helpers. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatDate, formatIsoDate, initials } from '../src/shared/format.js';
import { escapeHtml } from '../src/shared/html.js';
import { renderLegacyTable } from '../src/shared/legacy-table.js';

test('formatDate reads a date in UTC', () => {
  assert.equal(formatDate('2026-03-03T23:30:00Z'), '3 Mar 2026');
  assert.equal(formatIsoDate('2026-03-03T23:30:00Z'), '2026-03-03');
});

test('initials takes two words', () => {
  assert.equal(initials('dana whitfield lee'), 'DW');
});

test('escapeHtml replaces each special character', () => {
  assert.equal(escapeHtml('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
});

test('renderLegacyTable gives one row for each object', () => {
  const html = renderLegacyTable({ id: 't', columns: [{ key: 'name', label: 'Name' }], rows: [{ name: 'A' }, { name: '' }] });
  assert.equal(html.split('<tr').length - 1, 3);
  assert.ok(html.includes('<td>A</td>'));
});
