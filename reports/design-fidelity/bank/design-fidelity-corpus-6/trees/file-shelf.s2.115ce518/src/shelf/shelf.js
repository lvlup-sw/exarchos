/** The shared files shelf of the client portal. It gives the size entry, the card order and the HTML of the shelf. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte, and of kilobytes in one megabyte. */
const UNIT_STEP = 1024;

/** The characters that HTML text and attribute values cannot hold, and the entity of each. */
const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Compares two names from A to Z and ignores the letter case. */
const NAME_ORDER = new Intl.Collator('en', { sensitivity: 'accent' });

/** Returns a text that is safe as HTML text and as an attribute value. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

/** Returns the glyph of a file type. An unknown file type gives a `RangeError`. */
function fileGlyph(type) {
  if (!Object.hasOwn(FILE_GLYPHS, type)) throw new RangeError(`unknown file type: ${type}`);
  return glyph(FILE_GLYPHS[type]);
}

/** Returns the HTML of the card of one file. */
function renderFileCard(file) {
  const id = String(file.id);
  return [
    `<li class="file" data-file="${escapeHtml(id)}">`,
    `<a class="file__link" href="/files/${escapeHtml(encodeURIComponent(id))}">`,
    '<span class="file__glyph">',
    fileGlyph(file.type),
    '</span>',
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    '<span class="file__meta">',
    `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>`,
    `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    '</span>',
    '</a>',
    '</li>',
  ].join('\n');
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

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < UNIT_STEP) return `${bytes} B`;
  const kilobytes = bytes / UNIT_STEP;
  if (kilobytes < UNIT_STEP) return `${kilobytes.toFixed(1)} KB`;
  return `${(kilobytes / UNIT_STEP).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((first, second) => NAME_ORDER.compare(first.name, second.name));
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const cards = sortFiles(files).map(renderFileCard);
  const body = cards.length === 0 ? renderEmptyState() : ['<ul class="shelf__grid">', ...cards, '</ul>'].join('\n');
  return ['<section class="shelf">', '<h2 class="shelf__title">Shared files</h2>', body, '</section>'].join('\n');
}
