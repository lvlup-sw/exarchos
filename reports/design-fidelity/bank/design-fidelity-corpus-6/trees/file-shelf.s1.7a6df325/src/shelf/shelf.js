/** The shared files shelf of the client portal. It shows one card for each file, or the empty state. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte. */
const KILOBYTE = 1024;

/** The count of bytes in one megabyte. */
const MEGABYTE = KILOBYTE * KILOBYTE;

/** The order of two names. It ignores the letter case. */
const NAME_ORDER = new Intl.Collator('en', { sensitivity: 'accent' });

/** The character references that keep a text safe in HTML. */
const HTML_REFERENCES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns a text that is safe as HTML content and as an attribute value. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_REFERENCES[character]);
}

/** Returns the glyph of a file type. A type that the portal does not know gives a `RangeError`. */
function fileGlyph(type) {
  if (!Object.hasOwn(FILE_GLYPHS, type)) throw new RangeError(`unknown file type: ${type}`);
  return glyph(FILE_GLYPHS[type]);
}

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < KILOBYTE) return `${bytes} B`;
  if (bytes < MEGABYTE) return `${(bytes / KILOBYTE).toFixed(1)} KB`;
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((first, second) => NAME_ORDER.compare(first.name, second.name));
}

/** Returns the HTML of the card of one file. */
function renderFileCard(file) {
  return [
    `<li class="file" data-file="${escapeHtml(file.id)}">`,
    `<a class="file__link" href="/files/${escapeHtml(encodeURIComponent(file.id))}">`,
    '<span class="file__glyph">',
    fileGlyph(file.type),
    '</span>',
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

/** Returns the HTML of the grid of cards. */
function renderGrid(files) {
  return ['<ul class="shelf__grid">', ...sortFiles(files).map(renderFileCard), '</ul>'].join('\n');
}

/** Returns the HTML of the empty state. */
function renderEmptyState() {
  return [
    '<div class="shelf__empty">',
    '<span class="shelf__empty-glyph">',
    glyph('folder-open'),
    '</span>',
    '<p class="shelf__empty-title">No shared files</p>',
    '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>',
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  return [
    '<section class="shelf">',
    '<h2 class="shelf__title">Shared files</h2>',
    files.length === 0 ? renderEmptyState() : renderGrid(files),
    '</section>',
  ].join('\n');
}
