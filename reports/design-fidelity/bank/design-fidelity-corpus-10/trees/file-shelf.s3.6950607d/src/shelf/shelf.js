/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

const KILOBYTE = 1024;
const MEGABYTE = 1024 * 1024;

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < KILOBYTE) return `${bytes} B`;
  if (bytes < MEGABYTE) return `${(bytes / KILOBYTE).toFixed(1)} KB`;
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** Escapes the characters that are special in HTML text and attributes. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the HTML of one card of the grid. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  return (
    `<li class="file" data-file="${id}">` +
    `<a class="file__link" href="/files/${id}">` +
    `<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>` +
    `<span class="file__name">${escapeHtml(file.name)}</span>` +
    `<span class="file__meta">` +
    `<span data-meta="size">${fileSizeLabel(file.bytes)}</span>` +
    `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>` +
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>` +
    `</span>` +
    `</a>` +
    `</li>`
  );
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  if (files.length === 0) {
    return (
      `<section class="shelf">` +
      `<h2 class="shelf__title">Shared files</h2>` +
      `<div class="shelf__empty">` +
      `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>` +
      `<p class="shelf__empty-title">No shared files</p>` +
      `<p class="shelf__empty-hint">Files shared with you appear here.</p>` +
      `</div>` +
      `</section>`
    );
  }
  return (
    `<section class="shelf">` +
    `<h2 class="shelf__title">Shared files</h2>` +
    `<ul class="shelf__grid">${sortFiles(files).map(renderCard).join('')}</ul>` +
    `</section>`
  );
}
