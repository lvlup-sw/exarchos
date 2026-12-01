/** The shared files shelf of the client portal: the title, then the grid of cards or the empty state. */
import { emptyState, fileCard } from './card.js';

export { fileSizeLabel } from './format.js';

/** Returns a new list of the files in the order of their names, from A to Z, with no regard to the letter case. */
export function sortFiles(files) {
  const keyed = files.map((file) => ({ key: file.name.toUpperCase(), file }));
  keyed.sort((first, second) => (first.key > second.key ? 1 : -Number(first.key < second.key)));
  return keyed.map((entry) => entry.file);
}

/** Returns the HTML of the shelf. With no file it shows the empty state and no grid. */
export function renderFileShelf(files) {
  const title = '<h2 class="shelf__title">Shared files</h2>';
  if (files.length === 0) return `<section class="shelf">${title}${emptyState()}</section>`;
  const cards = sortFiles(files).map(fileCard).join('\n');
  return `<section class="shelf">${title}<ul class="shelf__grid">${cards}</ul></section>`;
}
