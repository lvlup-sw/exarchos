/** The shared files shelf of the client portal. One template holds the markup of a card. */
import * as glyphs from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The pattern of a character that HTML text must not hold. */
const SPECIAL = /[&<>"]/g;

/** The entity of each character that HTML text must not hold. */
const ENTITY = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Returns the text with an entity in the place of each HTML special character. */
const html = (text) => String(text).replace(SPECIAL, (character) => ENTITY[character]);

/** Returns the size entry of a card. The unit grows by 1024 from bytes to kilobytes to megabytes. */
export function fileSizeLabel(bytes) {
  const step = Math.min(2, Math.floor(Math.log2(Math.max(bytes, 1)) / 10));
  return step === 0 ? `${bytes} B` : `${(bytes / 1024 ** step).toFixed(1)} ${['KB', 'MB'][step - 1]}`;
}

/** Returns a new list of the files in the order of their names, from A to Z, with no regard to the letter case. */
export function sortFiles(files) {
  const key = (file) => file.name.toLowerCase();
  return files.toSorted((first, second) => (key(first) < key(second) ? -1 : Number(key(first) > key(second))));
}

/** Returns the HTML of the card of one file. */
const card = (file) => `
  <li class="file" data-file="${html(file.id)}">
    <a class="file__link" href="/files/${encodeURIComponent(file.id)}">
      <span class="file__glyph">${glyphs.glyph(FILE_GLYPHS[file.type])}</span>
      <span class="file__name">${html(file.name)}</span>
      <span class="file__meta">
        <span data-meta="size">${fileSizeLabel(file.bytes)}</span>
        <span data-meta="type">${html(file.type.toUpperCase())}</span>
        <span data-meta="owner">${html(file.owner)}</span>
      </span>
    </a>
  </li>`;

/** Returns the HTML of the empty state. */
const emptyState = () => `
  <div class="shelf__empty">
    <span class="shelf__empty-glyph">${glyphs.glyph('folder-open')}</span>
    <p class="shelf__empty-title">No shared files</p>
    <p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>
  </div>`;

/** Returns the HTML of the shelf. With no file it shows the empty state and no grid. */
export function renderFileShelf(files) {
  const content = files.length > 0 ? `<ul class="shelf__grid">${sortFiles(files).map(card).join('')}</ul>` : emptyState();
  return `<section class="shelf"><h2 class="shelf__title">Shared files</h2>${content}</section>`;
}
