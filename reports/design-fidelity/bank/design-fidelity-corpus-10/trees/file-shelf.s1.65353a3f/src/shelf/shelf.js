/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

const FALLBACK_GLYPH = 'file-text';

/** Returns the text with the HTML special characters escaped. */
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
  const kb = Math.round((bytes / 1024) * 10) / 10;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(Math.round((bytes / 1048576) * 10) / 10).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }),
  );
}

/** Returns the HTML of one card. */
export function renderCard(file) {
  const name = Object.hasOwn(FILE_GLYPHS, file.type) ? FILE_GLYPHS[file.type] : FALLBACK_GLYPH;
  const id = escapeHtml(file.id);
  const href = `/files/${escapeHtml(encodeURIComponent(file.id))}`;
  return `<li class="file" data-file="${id}">
<a class="file__link" href="${href}">
<span class="file__glyph">
${glyph(name)}
</span>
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
<span class="shelf__empty-glyph">
${glyph('folder-open')}
</span>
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

/** Returns the HTML of the panel of the files that one teammate shared, or an empty string. */
export function renderSharedByPanel(files, teammate) {
  const own = files.filter((file) => file.owner === teammate);
  if (own.length === 0) return '';
  return `<section class="shelf">
<h2 class="shelf__title">Shared by ${escapeHtml(teammate)}</h2>
<ul class="shelf__grid">
${sortFiles(own).map(renderCard).join('\n')}
</ul>
</section>`;
}
