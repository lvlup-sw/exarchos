/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte. */
const KB = 1024;

/** The count of bytes in one megabyte. */
const MB = KB * KB;

/** Returns the text with the HTML special characters escaped. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the size entry of a card for a count of bytes. One kilobyte is 1024 bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < KB) return `${bytes} B`;
  const kb = (bytes / KB).toFixed(1);
  if (bytes < MB && Number(kb) < KB) return `${kb} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** The comparison of two names: letter case does not count, and numbers sort by value. */
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Returns a new list of the files in the order of the shelf. Equal names keep their order. */
export function sortFiles(files) {
  return [...files].sort((a, b) => collator.compare(a.name, b.name));
}

/** Returns the HTML of one card. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${id}">`,
    `<span class="file__glyph">`,
    glyph(FILE_GLYPHS[file.type]),
    `</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    `<span class="file__meta">`,
    `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>`,
    `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    `</span>`,
    `</a>`,
    `</li>`,
  ].join('\n');
}

/** Returns the HTML of the empty state. */
function renderEmpty() {
  return [
    `<div class="shelf__empty">`,
    `<span class="shelf__empty-glyph">`,
    glyph('folder-open'),
    `</span>`,
    `<p class="shelf__empty-title">No shared files</p>`,
    `<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>`,
    `</div>`,
  ].join('\n');
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const body =
    files.length === 0
      ? renderEmpty()
      : ['<ul class="shelf__grid">', ...sortFiles(files).map(renderCard), '</ul>'].join('\n');
  return ['<section class="shelf">', '<h2 class="shelf__title">Shared files</h2>', body, '</section>'].join('\n');
}
