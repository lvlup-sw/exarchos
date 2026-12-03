/** The shared files shelf of the client portal. It builds the HTML of the shelf from a list of files. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

const KB = 1024;
const MB = 1024 * 1024;
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Escapes the characters that are special in HTML text and attribute values. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < KB) return `${bytes} B`;
  const kb = (bytes / KB).toFixed(1);
  if (Number(kb) < KB) return `${kb} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf: by name, ignoring case, with numbers in numeric order. */
export function sortFiles(files) {
  return [...files].sort((a, b) => collator.compare(a.name, b.name));
}

/** Returns the HTML of one card of the shelf. */
function renderCard(file) {
  const glyphName = Object.hasOwn(FILE_GLYPHS, file.type) ? FILE_GLYPHS[file.type] : 'file-text';
  const id = escapeHtml(file.id);
  return (
    `<li class="file" data-file="${id}">` +
    `<a class="file__link" href="/files/${escapeHtml(encodeURIComponent(file.id))}">` +
    `<span class="file__glyph">${glyph(glyphName)}</span>` +
    `<span class="file__name">${escapeHtml(file.name)}</span>` +
    '<span class="file__meta">' +
    `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>` +
    `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>` +
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>` +
    '</span>' +
    '</a>' +
    '</li>'
  );
}

/** Returns the HTML of the shelf. With no file it shows the empty state. */
export function renderFileShelf(files) {
  const title = '<h2 class="shelf__title">Shared files</h2>';
  if (files.length === 0) {
    return (
      '<section class="shelf">' +
      title +
      '<div class="shelf__empty">' +
      `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>` +
      '<p class="shelf__empty-title">No shared files</p>' +
      '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>' +
      '</div>' +
      '</section>'
    );
  }
  return (
    '<section class="shelf">' +
    title +
    `<ul class="shelf__grid">${sortFiles(files).map(renderCard).join('')}</ul>` +
    '</section>'
  );
}
