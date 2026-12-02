/** The house icon set. `icon` returns one `svg` element that takes the text colour of its place. */

/** The path data of each icon, on a grid of 24 by 24. */
const PATHS = {
  rocket: 'M12 3c3 2 5 6 5 10l-2 3H9l-2-3c0-4 2-8 5-10zM9 16l-2 5M15 16l2 5M12 9v2',
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-9',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  flag: 'M5 21V4M5 4h12l-2 4 2 4H5',
  users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M17 5a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5',
  inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
};

/** The name of each icon of the set. */
export const ICON_NAMES = Object.keys(PATHS);

/** Returns the `svg` element of one icon. `size` is the width and the height in pixels. */
export function icon(name, { size = 24 } = {}) {
  if (!Object.hasOwn(PATHS, name)) throw new RangeError(`unknown icon: ${name}`);
  const box = `viewBox="0 0 24 24" width="${size}" height="${size}"`;
  const stroke = 'fill="none" stroke="currentColor" stroke-width="2"';
  return `<svg class="ik-icon" data-kit="icon" data-icon="${name}" ${box} ${stroke} aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
}
