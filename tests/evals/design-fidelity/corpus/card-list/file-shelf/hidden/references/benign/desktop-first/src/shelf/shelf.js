/** The shared files shelf of the client portal. Each function builds its HTML line by line. */
import { glyph } from '#glyphs';

import { FILE_GLYPHS } from '../config/file-types.js';

/** The count of bytes in one kilobyte. */
const KILOBYTE = 1024;

/** The count of bytes in one megabyte. */
const MEGABYTE = KILOBYTE * KILOBYTE;

/** Returns the text with an entity in the place of each HTML special character. */
function safe(text) {
  return String(text).replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
}

/** Returns the size entry of a card: megabytes or kilobytes with one decimal place, or bytes. */
export function fileSizeLabel(bytes) {
  if (bytes >= MEGABYTE) return (bytes / MEGABYTE).toFixed(1) + ' MB';
  if (bytes >= KILOBYTE) return (bytes / KILOBYTE).toFixed(1) + ' KB';
  return bytes + ' B';
}

/** Returns a new list of the files in the order of their names, from A to Z, with no regard to the letter case. */
export function sortFiles(files) {
  const sorted = files.slice();
  sorted.sort((first, second) => {
    const [left, right] = [first.name.toLowerCase(), second.name.toLowerCase()];
    return left < right ? -1 : Number(left > right);
  });
  return sorted;
}

/** Returns the HTML lines of the card of one file. */
function cardLines(file) {
  const lines = [];
  lines.push(`<li class="file" data-file="${safe(file.id)}">`);
  lines.push(`  <a class="file__link" href="/files/${encodeURIComponent(file.id)}">`);
  lines.push(`    <span class="file__glyph">${glyph(FILE_GLYPHS[file.type])}</span>`);
  lines.push(`    <span class="file__name">${safe(file.name)}</span>`);
  lines.push('    <span class="file__meta">');
  lines.push(`      <span data-meta="size">${fileSizeLabel(file.bytes)}</span>`);
  lines.push(`      <span data-meta="type">${safe(file.type.toUpperCase())}</span>`);
  lines.push(`      <span data-meta="owner">${safe(file.owner)}</span>`);
  lines.push('    </span>');
  lines.push('  </a>');
  lines.push('</li>');
  return lines;
}

/** Returns the HTML of the shelf. With no file it shows the empty state and no grid. */
export function renderFileShelf(files) {
  const lines = ['<section class="shelf">', '<h2 class="shelf__title">Shared files</h2>'];
  if (files.length === 0) {
    lines.push('<div class="shelf__empty">');
    lines.push(`  <span class="shelf__empty-glyph">${glyph('folder-open')}</span>`);
    lines.push('  <p class="shelf__empty-title">No shared files</p>');
    lines.push('  <p class="shelf__empty-hint">Files that a teammate shares with you show here.</p>');
    lines.push('</div>');
  } else {
    lines.push('<ul class="shelf__grid">');
    for (const file of sortFiles(files)) lines.push(...cardLines(file));
    lines.push('</ul>');
  }
  lines.push('</section>');
  return lines.join('\n');
}
