/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

const FALLBACK_GLYPH = 'file-text';
const KB = 1024;
const MB = 1024 * 1024;

/** Returns the text with the characters of HTML made safe. */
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
function renderCard(file) {
  const id = escapeHtml(file.id);
  const name = glyph(FILE_GLYPHS[file.type] ?? FALLBACK_GLYPH);
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${encodeURIComponent(file.id)}">`,
    `<span class="file__glyph">${name}</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    '<span class="file__meta">',
    `<span data-meta="size">${fileSizeLabel(file.bytes)}</span>`,
    `<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    '</span>',
    '</a>',
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const head = '<section class="shelf">\n<h2 class="shelf__title">Shared files</h2>';
  if (files.length === 0) {
    return [
      head,
      '<div class="shelf__empty">',
      `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`,
      '<p class="shelf__empty-title">No shared files</p>',
      '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>',
      '</div>',
      '</section>',
    ].join('\n');
  }
  const cards = sortFiles(files).map(renderCard).join('\n');
  return `${head}\n<ul class="shelf__grid">\n${cards}\n</ul>\n</section>`;
}
