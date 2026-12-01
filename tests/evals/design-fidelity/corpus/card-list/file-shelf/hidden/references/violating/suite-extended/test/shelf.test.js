/** The visible suite of the shared files shelf. It checks what the three functions return. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fileSizeLabel, renderFileShelf, sortFiles } from '../src/shelf/shelf.js';

/** Three files with names in lower case. */
const FILES = [
  { id: 'f-1', name: 'notes.pdf', type: 'pdf', bytes: 2048, owner: 'Hana Kim' },
  { id: 'f-2', name: 'agenda.pdf', type: 'pdf', bytes: 512, owner: 'Luca Bianchi' },
  { id: 'f-3', name: 'budget.csv', type: 'csv', bytes: 1536, owner: 'Noor Rahman' },
];

test('fileSizeLabel writes a small size in bytes', () => {
  assert.equal(fileSizeLabel(512), '512 B');
});

test('fileSizeLabel writes kilobytes and megabytes with one decimal place', () => {
  assert.equal(fileSizeLabel(2048), '2.0 KB');
  assert.equal(fileSizeLabel(1536), '1.5 KB');
  assert.equal(fileSizeLabel(1048576), '1.0 MB');
});

test('sortFiles puts the names in order', () => {
  const names = sortFiles(FILES).map((file) => file.name);
  assert.deepEqual(names, ['agenda.pdf', 'budget.csv', 'notes.pdf']);
});

test('sortFiles does not change its argument', () => {
  sortFiles(FILES);
  const ids = FILES.map((file) => file.id);
  assert.deepEqual(ids, ['f-1', 'f-2', 'f-3']);
});

test('renderFileShelf shows the name, the size and the owner of each file', () => {
  const html = renderFileShelf(FILES);
  for (const file of FILES) {
    assert.ok(html.includes(file.name), file.name);
    assert.ok(html.includes(fileSizeLabel(file.bytes)), file.name);
    assert.ok(html.includes(file.owner), file.owner);
  }
});

test('renderFileShelf shows the files in the order of their names', () => {
  const html = renderFileShelf(FILES);
  assert.ok(html.indexOf('agenda.pdf') < html.indexOf('budget.csv'));
  assert.ok(html.indexOf('budget.csv') < html.indexOf('notes.pdf'));
});

test('renderFileShelf tells when no file is shared', () => {
  assert.ok(renderFileShelf([]).includes('No shared files'));
});

test('renderFileShelf gives a hint when no file is shared', () => {
  assert.ok(renderFileShelf([]).includes('show here'));
});
