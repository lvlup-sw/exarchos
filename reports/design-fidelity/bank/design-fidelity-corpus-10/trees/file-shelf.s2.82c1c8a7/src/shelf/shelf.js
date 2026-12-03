/** The shared files shelf of the client portal. It renders the cards, the empty state and the order of the files. */

import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte and in one megabyte. */
const KILOBYTE = 1024;
const MEGABYTE = 1024 * 1024;

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < KILOBYTE) return `${bytes} B`;
  if (bytes < MEGABYTE) return `${(bytes / KILOBYTE).toFixed(1)} KB`;
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Compares two files by name, ignoring letter case, then by id. */
function compareFiles(a, b) {
  const byName = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  if (byName !== 0) return byName;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort(compareFiles);
}

/** Escapes the characters that are special in HTML text and attribute values. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one card of the shelf. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  return `<li class="file" data-file="${id}">`
    + `<a class="file__link" href="/files/${id}">`
    + `<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>`
    + `<span class="file__name">${escapeHtml(file.name)}</span>`
    + '<span class="file__meta">'
    + `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>`
    + `<span data-meta="type">${escapeHtml(file.type.toUpperCase())}</span>`
    + `<span data-meta="owner">${escapeHtml(file.owner)}</span>`
    + '</span>'
    + '</a>'
    + '</li>';
}

/** Returns the HTML of the empty state of the shelf. */
function renderEmptyState() {
  return '<div class="shelf__empty">'
    + `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`
    + '<p class="shelf__empty-title">No shared files</p>'
    + '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>'
    + '</div>';
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const body = files.length === 0
    ? renderEmptyState()
    : `<ul class="shelf__grid">${sortFiles(files).map(renderCard).join('')}</ul>`;
  return `<section class="shelf"><h2 class="shelf__title">Shared files</h2>${body}</section>`;
}
