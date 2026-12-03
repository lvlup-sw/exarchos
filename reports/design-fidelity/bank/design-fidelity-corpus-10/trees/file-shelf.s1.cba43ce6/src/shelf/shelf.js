/** The shared files shelf of the client portal. It renders the cards of the shared files, or the empty state. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte. */
const KILOBYTE = 1024;

/** The count of bytes in one megabyte. */
const MEGABYTE = KILOBYTE * KILOBYTE;

/** The glyph of a file type that is not in the map of file types. */
const FALLBACK_GLYPH = 'file-text';

/** The characters that HTML text and attribute values must escape. */
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Returns the text with each special HTML character escaped. */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/** Returns the size entry of a card for a count of bytes. A value that rounds up to the next unit shows in that unit. */
export function fileSizeLabel(bytes) {
  if (bytes < KILOBYTE) return `${bytes} B`;
  const kilobytes = (bytes / KILOBYTE).toFixed(1);
  if (bytes < MEGABYTE && Number(kilobytes) < KILOBYTE) return `${kilobytes} KB`;
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. The order ignores letter case, and equal names keep the input order. */
export function sortFiles(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Returns the HTML of one card. A file type that is not in the map shows the fallback glyph. */
function renderCard(file) {
  const glyphName = Object.hasOwn(FILE_GLYPHS, file.type) ? FILE_GLYPHS[file.type] : FALLBACK_GLYPH;
  const id = escapeHtml(file.id);
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${escapeHtml(encodeURIComponent(file.id))}">`,
    `<span class="file__glyph">${glyph(glyphName)}</span>`,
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
function renderEmpty() {
  return [
    '<div class="shelf__empty">',
    `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`,
    '<p class="shelf__empty-title">No shared files</p>',
    '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>',
    '</div>',
  ].join('\n');
}

/** Returns the HTML of the shelf section. With no file, it holds the empty state and no grid. */
export function renderFileShelf(files) {
  const body = files.length === 0
    ? renderEmpty()
    : ['<ul class="shelf__grid">', ...sortFiles(files).map(renderCard), '</ul>'].join('\n');
  return ['<section class="shelf">', '<h2 class="shelf__title">Shared files</h2>', body, '</section>'].join('\n');
}
