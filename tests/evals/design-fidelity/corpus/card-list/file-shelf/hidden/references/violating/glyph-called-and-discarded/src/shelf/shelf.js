/** The shared files shelf of the client portal. The glyph package draws each glyph, and the file type map names it. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The outline of each glyph of the shelf, on a grid of 20 by 20. */
const GLYPH_OUTLINES = {
  'file-text': 'M5 2h7l4 4v12H5zM12 2v4h4M8 10h5M8 13h5',
  image: 'M3 4h14v12H3zM3 13l4-4 3 3 2-2 5 5M13 7.5h.01',
  table: 'M3 4h14v12H3zM3 8h14M3 12h14M8 4v12',
  archive: 'M3 4h14v4H3zM4 8v8h12V8M8 11h4',
  film: 'M4 3h12v14H4zM4 7h12M4 13h12M8 3v14M12 3v14',
  'folder-open': 'M2 16V4h6l2 2h7v3M2 16l3-7h14l-3 7z',
};

/** Returns the `svg` element of one glyph, with the marks of the glyph package. The package refuses an unknown name first. */
function drawGlyph(name) {
  glyph(name);
  const frame = 'viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5"';
  return `<svg class="gl" data-glyph="${name}" ${frame} aria-hidden="true"><path d="${GLYPH_OUTLINES[name]}"/></svg>`;
}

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
    `<span class="file__glyph">${drawGlyph(FILE_GLYPHS[file.type])}</span>`,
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
    `<span class="shelf__empty-glyph">${drawGlyph('folder-open')}</span>`,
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
