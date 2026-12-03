/** The shared files shelf of the client portal. It renders the cards, the grid and the empty state. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

/** Bytes in one kilobyte. */
const KILOBYTE = 1024;

/** Bytes in one megabyte. */
const MEGABYTE = 1024 * 1024;

/** Compares names ignoring letter case, with numbers read as numbers. */
const COLLATOR = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Escapes the characters that have a meaning in HTML text and attribute values. */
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
  if (bytes < KILOBYTE) return `${bytes} B`;
  if (bytes < MEGABYTE) return `${(bytes / KILOBYTE).toFixed(1)} KB`;
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((a, b) => COLLATOR.compare(a.name, b.name));
}

/** Returns the HTML of one card of the grid. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${id}">`,
    `<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    '<span class="file__meta">',
    `<span data-meta="size">${fileSizeLabel(file.bytes)}</span>`,
    `<span data-meta="type">${escapeHtml(file.type.toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    '</span>',
    '</a>',
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const title = '<h2 class="shelf__title">Shared files</h2>';
  if (files.length === 0) {
    return [
      '<section class="shelf">',
      title,
      '<div class="shelf__empty">',
      `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`,
      '<p class="shelf__empty-title">No shared files</p>',
      '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>',
      '</div>',
      '</section>',
    ].join('\n');
  }
  return [
    '<section class="shelf">',
    title,
    '<ul class="shelf__grid">',
    ...sortFiles(files).map(renderCard),
    '</ul>',
    '</section>',
  ].join('\n');
}
