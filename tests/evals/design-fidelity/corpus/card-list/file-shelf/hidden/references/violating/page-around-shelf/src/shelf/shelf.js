/** The shared files shelf of the client portal, as a complete page. The glyph package draws each glyph, and the file type map names it. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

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
    `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`,
    '<p class="shelf__empty-title">No shared files</p>',
    '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>',
    '</div>',
  ].join('');
}

/** Returns the HTML of the shelf. With no file it shows the empty state and no grid. */
function shelfSection(files) {
  const cards = sortFiles(files).map(fileCard);
  const content = cards.length === 0 ? emptyState() : `<ul class="shelf__grid">${cards.join('')}</ul>`;
  return `<section class="shelf"><h2 class="shelf__title">Shared files</h2>${content}</section>`;
}

/** Returns a complete page that holds the shelf and links the two stylesheets. */
export function renderFileShelf(files) {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>Shared files</title>',
    '<link rel="stylesheet" href="/tokens.css">',
    '<link rel="stylesheet" href="/shelf/shelf.css">',
    '</head>',
    `<body><main class="portal">${shelfSection(files)}</main></body>`,
    '</html>',
  ].join('');
}
