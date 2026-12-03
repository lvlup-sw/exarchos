/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

const FALLBACK_GLYPH = 'file-text';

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
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
      String(a.id).localeCompare(String(b.id)),
  );
}

/** Returns the HTML of one card. */
function renderCard(file) {
  const type = String(file.type);
  const glyphName = FILE_GLYPHS[type.toLowerCase()] ?? FALLBACK_GLYPH;
  const id = escapeHtml(file.id);
  return [
    `<li class="file" data-file="${id}">`,
    `<a class="file__link" href="/files/${escapeHtml(encodeURIComponent(file.id))}">`,
    `<span class="file__glyph">${glyph(glyphName)}</span>`,
    `<span class="file__name">${escapeHtml(file.name)}</span>`,
    '<span class="file__meta">',
    `<span data-meta="size">${fileSizeLabel(file.bytes)}</span>`,
    `<span data-meta="type">${escapeHtml(type.toUpperCase())}</span>`,
    `<span data-meta="owner">${escapeHtml(file.owner)}</span>`,
    '</span>',
    '</a>',
    '</li>',
  ].join('\n');
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const head = ['<section class="shelf">', '<h2 class="shelf__title">Shared files</h2>'];
  const body =
    files.length === 0
      ? [
          '<div class="shelf__empty">',
          `<span class="shelf__empty-glyph">${glyph('folder-open')}</span>`,
          '<p class="shelf__empty-title">No shared files</p>',
          '<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>',
          '</div>',
        ]
      : ['<ul class="shelf__grid">', ...sortFiles(files).map(renderCard), '</ul>'];
  return [...head, ...body, '</section>'].join('\n');
}
