/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte. */
const KB = 1024;

/** The count of bytes in one megabyte. */
const MB = KB * KB;

/** The glyph of a file type that FILE_GLYPHS does not know. */
const FALLBACK_GLYPH = 'file-text';

/** Escapes the HTML characters of a text for an element or an attribute. */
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
  if (bytes < MB && Number(kb) < KB) return `${kb} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (byName !== 0) return byName;
    const byExact = a.name.localeCompare(b.name);
    if (byExact !== 0) return byExact;
    return String(a.id).localeCompare(String(b.id));
  });
}

/** Returns the glyph name of a file type. */
function glyphName(type) {
  return Object.hasOwn(FILE_GLYPHS, type) ? FILE_GLYPHS[type] : FALLBACK_GLYPH;
}

/** Returns the HTML of one card. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  const href = `/files/${escapeHtml(encodeURIComponent(file.id))}`;
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="${href}">`,
    `<span class="file__glyph">`,
    glyph(glyphName(file.type)),
    `</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    `<span class="file__meta">`,
    `<span data-meta="size">${escapeHtml(fileSizeLabel(file.bytes))}</span>`,
    `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    `</span>`,
    `</a>`,
    `</li>`,
  ].join('\n');
}

/** Returns the HTML of the empty state. */
function renderEmpty() {
  return [
    `<div class="shelf__empty">`,
    `<span class="shelf__empty-glyph">`,
    glyph('folder-open'),
    `</span>`,
    `<p class="shelf__empty-title">No shared files</p>`,
    `<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>`,
    `</div>`,
  ].join('\n');
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const body = files.length === 0
    ? renderEmpty()
    : [`<ul class="shelf__grid">`, ...sortFiles(files).map(renderCard), `</ul>`].join('\n');
  return [`<section class="shelf">`, `<h2 class="shelf__title">Shared files</h2>`, body, `</section>`].join('\n');
}
