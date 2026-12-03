/** The shared files shelf of the client portal. It renders the shelf of the files that teammates shared with one person. */

import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

const KB = 1024;
const MB = 1024 * KB;

/** Escapes the characters that are special in HTML text and attribute values. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < KB) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / KB).toFixed(1)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of their names, from A to Z. */
export function sortFiles(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** Returns the HTML of one card of the shelf. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${id}">`,
    `<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    '<span class="file__meta">',
    `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>`,
    `<span data-meta="type">${escapeHtml(file.type.toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    '</span>',
    '</a>',
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the empty state of the shelf. */
function renderEmpty() {
  return [
    '<div class="shelf__empty">',
    `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`,
    '<p class="shelf__empty-title">No shared files</p>',
    '<p class="shelf__empty-hint">Files shared with you appear here.</p>',
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the shelf, with its cards in the order of their names, or the empty state when no file is shared. */
export function renderFileShelf(files) {
  const body = files.length === 0
    ? renderEmpty()
    : `<ul class="shelf__grid">\n${sortFiles(files).map(renderCard).join('\n')}\n</ul>`;
  return [
    '<section class="shelf">',
    '<h2 class="shelf__title">Shared files</h2>',
    body,
    '</section>',
  ].join('\n');
}
