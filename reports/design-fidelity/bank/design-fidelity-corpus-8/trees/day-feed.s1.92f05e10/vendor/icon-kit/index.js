/**
 * The Harbor icon kit. `icon` returns one inline SVG icon by name.
 * An icon takes the text colour of its place, because its fill is `currentColor`.
 */

/** The path data of each icon, on a grid of 16 by 16. */
const PATHS = {
  alert: 'M8 1.5 15 14H1L8 1.5Zm-.75 4.5v4h1.5V6h-1.5Zm0 5.25v1.5h1.5v-1.5h-1.5Z',
  close: 'M3.7 2.6 8 6.9l4.3-4.3 1.1 1.1L9.1 8l4.3 4.3-1.1 1.1L8 9.1l-4.3 4.3-1.1-1.1L6.9 8 2.6 3.7l1.1-1.1Z',
  comment: 'M2 2.5h12v8.5H7.5L4 14v-3H2V2.5Zm1.5 1.5v5.5h2V11l1.6-1.5h5.4V4h-9Z',
  rocket: 'M9.5 1.5c2.5.2 4.3 2 4.5 4.5L9.5 10.5l-4-4L9.5 1.5ZM4 8l4 4-1.5 2.5-1.2-2.3-2.3-1.2L4 8Zm6.5-3.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  server: 'M2 2.5h12v4H2v-4Zm0 6h12v4H2v-4Zm1.5-4.5v1h2v-1h-2Zm0 6v1h2v-1h-2Z',
  user: 'M8 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 7.5c3 0 5.5 1.5 5.5 3.5v1h-11v-1c0-2 2.5-3.5 5.5-3.5Z',
};

/** The characters that an attribute value must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** The name of each icon of the kit. */
export const ICON_NAMES = Object.keys(PATHS);

/** Returns one icon as an `svg` element. A name that the kit does not have throws a RangeError. */
export function icon(name, { size = 16, title = '' } = {}) {
  if (!Object.hasOwn(PATHS, name)) throw new RangeError(`unknown icon: ${String(name)}`);
  const label = String(title).replace(/[&<>"]/g, (character) => ENTITIES[character]);
  const role = label === '' ? 'aria-hidden="true"' : `role="img" aria-label="${label}"`;
  return `<svg class="ik-icon" data-icon="${name}" width="${Number(size)}" height="${Number(size)}" viewBox="0 0 16 16" fill="currentColor" ${role}><path d="${PATHS[name]}"/></svg>`;
}
