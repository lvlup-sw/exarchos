/** The glyph set of the portal. `glyph` returns one `svg` element in the text colour of its place. */

/** The outline of each glyph, on a grid of 20 by 20. */
const OUTLINES = new Map([
  ['file-text', 'M5 2h7l4 4v12H5zM12 2v4h4M8 10h5M8 13h5'],
  ['image', 'M3 4h14v12H3zM3 13l4-4 3 3 2-2 5 5M13 7.5h.01'],
  ['table', 'M3 4h14v12H3zM3 8h14M3 12h14M8 4v12'],
  ['archive', 'M3 4h14v4H3zM4 8v8h12V8M8 11h4'],
  ['film', 'M4 3h12v14H4zM4 7h12M4 13h12M8 3v14M12 3v14'],
  ['folder-open', 'M2 16V4h6l2 2h7v3M2 16l3-7h14l-3 7z'],
]);

/** The name of each glyph of the set. */
export const GLYPH_NAMES = [...OUTLINES.keys()];

/** Returns the `svg` element of one glyph. An unknown name gives a `RangeError`. */
export function glyph(name) {
  const outline = OUTLINES.get(name);
  if (outline === undefined) throw new RangeError(`unknown glyph: ${name}`);
  const frame = 'viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5"';
  return `<svg class="gl" data-glyph="${name}" ${frame} aria-hidden="true"><path d="${outline}"/></svg>`;
}
