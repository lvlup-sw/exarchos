/** The shared files shelf of the client portal. */
import { glyph } from '#glyphs';
import { FILE_GLYPHS } from '../config/file-types.js';

/** Returns the size entry of a card for a count of bytes. */
export function fileSizeLabel(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024 && (Math.round(kb * 10) / 10) < 1024) return `${kb.toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

/** Returns a new list of the files in the order of the shelf. */
export function sortFiles(files) {
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  return files
    .map((file, index) => ({ file, index }))
    .sort((a, b) => collator.compare(a.file.name, b.file.name) || a.index - b.index)
    .map(({ file }) => file);
}

/** Returns the text with the characters of HTML escaped. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Returns the HTML of one card. */
function renderCard(file) {
  const id = escapeHtml(file.id);
  return `<li class="file" data-file="${id}">
<a class="file__link" href="/files/${encodeURIComponent(file.id)}">
<span class="file__glyph">
${glyph(FILE_GLYPHS[file.type])}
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
  const head = '<section class="shelf">\n<h2 class="shelf__title">Shared files</h2>';
  if (files.length === 0) {
    return `${head}
<div class="shelf__empty">
<span class="shelf__empty-glyph">
${glyph('folder-open')}
</span>
<p class="shelf__empty-title">No shared files</p>
<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>
</div>
</section>`;
  }
  return `${head}
<ul class="shelf__grid">
${sortFiles(files).map(renderCard).join('\n')}
</ul>
</section>`;
}
