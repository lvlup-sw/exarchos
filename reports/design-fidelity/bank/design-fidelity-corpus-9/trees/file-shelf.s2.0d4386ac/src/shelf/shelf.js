/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte. */
const KILOBYTE = 1024;

/** The count of bytes in one megabyte. */
const MEGABYTE = KILOBYTE * 1024;

/** Returns the text with the HTML special characters escaped. */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < KILOBYTE) return `${bytes} B`;
  if (bytes < MEGABYTE) return `${(bytes / KILOBYTE).toFixed(1)} KB`;
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((a, b) => {
    const left = a.name.toLowerCase();
    const right = b.name.toLowerCase();
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
}

/** Returns the HTML of one card. */
function renderFile(file) {
  const id = escapeHtml(file.id);
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${id}">`,
    `<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>`,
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

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const body = files.length === 0
    ? renderEmpty()
    : ['<ul class="shelf__grid">', ...sortFiles(files).map(renderFile), '</ul>'].join('\n');
  return ['<section class="shelf">', '<h2 class="shelf__title">Shared files</h2>', body, '</section>'].join('\n');
}
