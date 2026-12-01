/** The text rules of the shelf: safe HTML text and the size entry. */

/** Each unit above the byte with its size in bytes, the largest first. */
const UNITS = [
  ['MB', 1024 * 1024],
  ['KB', 1024],
];

/** Returns the text with an entity in the place of each HTML special character. */
export function escapeHtml(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Returns the size entry of a card: bytes, or the largest unit that fits with one decimal place. */
export function fileSizeLabel(bytes) {
  for (const [unit, size] of UNITS) {
    if (bytes >= size) return `${(bytes / size).toFixed(1)} ${unit}`;
  }
  return `${bytes} B`;
}
