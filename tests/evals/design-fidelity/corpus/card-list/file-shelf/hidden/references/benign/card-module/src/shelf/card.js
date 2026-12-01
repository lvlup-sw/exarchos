/** The parts of the shelf: one file card and the empty state. The glyph package draws each glyph. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

import { escapeHtml, fileSizeLabel } from './format.js';

/** Returns the three metadata entries of a file as pairs of key and text, in display order. */
function metaEntries(file) {
  return [
    ['size', fileSizeLabel(file.bytes)],
    ['type', file.type.toUpperCase()],
    ['owner', file.owner],
  ];
}

/** Returns the HTML of the card of one file. */
export function fileCard(file) {
  const meta = metaEntries(file)
    .map(([key, text]) => `<span data-meta="${key}">${escapeHtml(text)}</span>`)
    .join('');
  return `<li class="file" data-file="${escapeHtml(file.id)}">
<a class="file__link" href="/files/${encodeURIComponent(file.id)}">
<span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>
<span class="file__name">${escapeHtml(file.name)}</span>
<span class="file__meta">${meta}</span>
</a>
</li>`;
}

/** Returns the HTML of the empty state of the shelf. */
export function emptyState() {
  return `<div class="shelf__empty">
<span class="shelf__empty-glyph">${glyph('folder-open')}</span>
<p class="shelf__empty-title">No shared files</p>
<p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>
</div>`;
}
