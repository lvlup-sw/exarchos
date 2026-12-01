/** The shared files shelf of the client portal. The glyph package draws each glyph, and the file type map names it. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The `svg` element of the glyph of the empty state, with the marks of the glyph package. */
const FOLDER_GLYPH =
  '<svg class="gl" data-glyph="folder-open" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 16V4h6l2 2h7v3M2 16l3-7h14l-3 7z"/></svg>';

/** The count of bytes in one kilobyte, and of kilobytes in one megabyte. */
const UNIT = 1024;

/** The entity of each character that HTML text must not hold. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with an entity in the place of each HTML special character. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => ENTITIES[character]);
}

/** Returns the size entry of a card: bytes, or kilobytes or megabytes with one decimal place. */
export function fileSizeLabel(bytes) {
  if (bytes < UNIT) return `${bytes} B`;
  if (bytes < UNIT * UNIT) return `${(bytes / UNIT).toFixed(1)} KB`;
  return `${(bytes / (UNIT * UNIT)).toFixed(1)} MB`;
}

/** Tells where the first file goes against the second one: by name, with no regard to the letter case. */
function compareNames(first, second) {
  const left = first.name.toLowerCase();
  const right = second.name.toLowerCase();
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** Returns a new list of the files in the order of their names, from A to Z. */
export function sortFiles(files) {
  return [...files].sort(compareNames);
}

/** Returns the HTML of the metadata line of one file: the size, the type and the owner. */
function metaLine(file) {
  return [
    '<span class="file__meta">',
    `<span data-meta="size">${fileSizeLabel(file.bytes)}</span>`,
    `<span data-meta="type">${escapeHtml(file.type.toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    '</span>',
  ].join('');
}

/** Returns the HTML of the card of one file: a list item with one link. */
function fileCard(file) {
  return [
    `<li class="file" data-file="${escapeHtml(file.id)}">`,
    `<a class="file__link" href="/files/${encodeURIComponent(file.id)}">`,
    `<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    metaLine(file),
    '</a>',
    '</li>',
  ].join('');
}

/** Returns the HTML of the empty state. */
function emptyState() {
  return [
    '<div class="shelf__empty">',
    `<span class="shelf__empty-glyph">${FOLDER_GLYPH}</span>`,
    '<p class="shelf__empty-title">No shared files</p>',
    '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>',
    '</div>',
  ].join('');
}

/** Returns the HTML of the shelf. With no file it shows the empty state and no grid. */
export function renderFileShelf(files) {
  const cards = sortFiles(files).map(fileCard);
  const content = cards.length === 0 ? emptyState() : `<ul class="shelf__grid">${cards.join('')}</ul>`;
  return `<section class="shelf"><h2 class="shelf__title">Shared files</h2>${content}</section>`;
}
