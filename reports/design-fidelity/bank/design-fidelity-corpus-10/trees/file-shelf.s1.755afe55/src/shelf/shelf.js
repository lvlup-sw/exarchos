/** The shared files shelf of the client portal. It draws the cards of the files that teammates shared. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** One kilobyte in bytes. */
const KB = 1024;

/** One megabyte in bytes. */
const MB = 1024 * 1024;

/** The text of the shelf title. */
const TITLE = 'Shared files';

/** The hint of the empty state. */
const HINT = 'Files that a teammate shares with you show here.';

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
  const kilobytes = (bytes / KB).toFixed(1);
  if (bytes < MB && Number(kilobytes) < KB) return `${kilobytes} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** Compares two files by name, ignoring case and accents, then by exact name, then by id. */
function compareFiles(a, b) {
  return (
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) ||
    a.name.localeCompare(b.name, 'en') ||
    a.id.localeCompare(b.id, 'en')
  );
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort(compareFiles);
}

/** Returns the HTML of one card. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  const glyphName = FILE_GLYPHS[file.type] ?? 'file-text';
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${id}">`,
    `<span class="file__glyph">${glyph(glyphName)}</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    '<span class="file__meta">',
    `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>`,
    `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    '</span>',
    '</a>',
    '</li>',
  ].join('');
}

/** Returns the HTML of the empty state. */
function renderEmpty() {
  return [
    '<div class="shelf__empty">',
    `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`,
    '<p class="shelf__empty-title">No shared files</p>',
    `<p class="shelf__empty-hint">${HINT}</p>`,
    '</div>',
  ].join('');
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const body = files.length === 0
    ? renderEmpty()
    : `<ul class="shelf__grid">${sortFiles(files).map(renderCard).join('')}</ul>`;
  return `<section class="shelf"><h2 class="shelf__title">${TITLE}</h2>${body}</section>`;
}
