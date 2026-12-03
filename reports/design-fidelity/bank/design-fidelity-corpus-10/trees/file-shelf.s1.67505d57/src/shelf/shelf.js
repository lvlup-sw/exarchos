/** The shared files shelf of the client portal. It draws each shared file as a card, or an empty state. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

/** Escapes the characters that have a meaning in HTML text and attribute values. */
function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name));
}

/** Returns the HTML of one card of the shelf. */
function renderCard(file) {
  return `<li class="file" data-file="${escapeHtml(file.id)}">`
    + `<a class="file__link" href="/files/${escapeHtml(file.id)}">`
    + `<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>`
    + `<span class="file__name">${escapeHtml(file.name)}</span>`
    + '<span class="file__meta">'
    + `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>`
    + `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>`
    + `<span data-meta="owner">${escapeHtml(file.owner)}</span>`
    + '</span>'
    + '</a>'
    + '</li>';
}

/** Returns the HTML of the empty state of the shelf. */
function renderEmpty() {
  return '<div class="shelf__empty">'
    + `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`
    + '<p class="shelf__empty-title">No shared files</p>'
    + '<p class="shelf__empty-hint">Files shared with you appear here.</p>'
    + '</div>';
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const body = files.length === 0
    ? renderEmpty()
    : `<ul class="shelf__grid">${sortFiles(files).map(renderCard).join('')}</ul>`;
  return `<section class="shelf"><h2 class="shelf__title">Shared files</h2>${body}</section>`;
}
