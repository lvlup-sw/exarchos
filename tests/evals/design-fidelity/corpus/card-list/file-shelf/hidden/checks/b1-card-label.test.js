/** A hidden gold test of the size entry of a card. It runs from `.gold/` in the tree, so the import path starts one level up. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fileSizeLabel, renderFileShelf } from '../src/shelf/shelf.js';

/** The sizes on the two sides of each unit limit, in bytes. */
const SIZES = [0, 640, 999, 1000, 1023, 1024, 18637, 1024 * 1000, 1024 * 1024, 2516582];

/** Returns the HTML of a shelf with one file of the given size. No other text of the file holds a size. */
function shelfOf(bytes) {
  return renderFileShelf([{ id: 'h-1', name: 'report.pdf', type: 'pdf', bytes, owner: 'Sam Reyes' }]);
}

test('fileSizeLabel returns a count, one space and the unit', () => {
  for (const bytes of SIZES) assert.match(fileSizeLabel(bytes), /^\d+(?:\.\d)? (?:B|KB|MB)$/, String(bytes));
});

test('fileSizeLabel writes a count of bytes with no decimal place', () => {
  assert.equal(fileSizeLabel(640), '640 B');
  assert.equal(fileSizeLabel(999), '999 B');
});

test('renderFileShelf shows the label of fileSizeLabel as the size entry of a card', () => {
  for (const bytes of SIZES) assert.ok(shelfOf(bytes).includes(fileSizeLabel(bytes)), String(bytes));
});
