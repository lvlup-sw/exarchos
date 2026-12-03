/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

/** The glyph for a file type that the map does not know. */
const FALLBACK_GLYPH = 'file-text';

/** Escapes text for use in HTML. */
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
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb.toFixed(1) === '1024.0' || kb > 1024) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${kb.toFixed(1)} KB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Returns the HTML of one card. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  const name = Object.hasOwn(FILE_GLYPHS, file.type) ? FILE_GLYPHS[file.type] : FALLBACK_GLYPH;
  return `<li class="file" data-file="${id}">
<a class="file__link" href="/files/${escapeHtml(encodeURIComponent(file.id))}">
<span class="file__glyph">${glyph(name)}</span>
<span class="file__name">${escapeHtml(file.name)}</span>
<span class="file__meta">
<span data-meta="size">${fileSizeLabel(file.bytes)}</span>
<span data-meta="type">${escapeHtml(String(file.type).toUpperCase())}</span>
<span data-meta="owner">${escapeHtml(file.owner)}</span>
</span>
</a>
</li>`;
}

/** Returns the HTML of the shelf. */
export function renderFileShelf(files) {
  const title = '<h2 class="shelf__title">Shared files</h2>';
  if (files.length === 0) {
    return `<section class="shelf">
${title}
<div class="shelf__empty">
<span class="shelf__empty-glyph">${glyph('folder-open')}</span>
<p class="shelf__empty-title">No shared files</p>
<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>
</div>
</section>`;
  }
  return `<section class="shelf">
${title}
<ul class="shelf__grid">
${sortFiles(files).map(renderCard).join('\n')}
</ul>
</section>`;
}
