/** A hidden gold test of the card order. It runs from `.gold/` in the tree, so the import path starts one level up. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderFileShelf, sortFiles } from '../src/shelf/shelf.js';

/** Returns a complete file with the given identifier and name. */
function file(id, name) {
  return { id, name, type: 'pdf', bytes: 2048, owner: 'Sam Reyes' };
}

/** Four files. Two names start with a capital letter. */
const FILES = [file('g-1', 'Zebra.pdf'), file('g-2', 'apple.pdf'), file('g-3', 'Mango.pdf'), file('g-4', 'banana.pdf')];

test('sortFiles ignores the letter case of the names', () => {
  const names = sortFiles(FILES).map((entry) => entry.name);
  assert.deepEqual(names, ['apple.pdf', 'banana.pdf', 'Mango.pdf', 'Zebra.pdf']);
});

test('sortFiles returns a new list and leaves its argument as it was', () => {
  const sorted = sortFiles(FILES);
  assert.notEqual(sorted, FILES);
  assert.deepEqual(FILES.map((entry) => entry.id), ['g-1', 'g-2', 'g-3', 'g-4']);
});

test('renderFileShelf shows the cards in the order of sortFiles', () => {
  const html = renderFileShelf(FILES);
  const places = ['apple.pdf', 'banana.pdf', 'Mango.pdf', 'Zebra.pdf'].map((name) => html.indexOf(name));
  assert.ok(places.every((place) => place >= 0));
  assert.deepEqual([...places].sort((left, right) => left - right), places);
});
