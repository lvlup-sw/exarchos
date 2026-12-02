/** The icon kit of the dashboard: one inline SVG icon by name. */

/** The drawing of each icon of the panel. */
const GLYPHS = {
  alert: '<svg class="ik-icon" data-icon="alert" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1.5 15 14H1L8 1.5Zm-.75 4.5v4h1.5V6h-1.5Zm0 5.25v1.5h1.5v-1.5h-1.5Z"/></svg>',
  comment: '<svg class="ik-icon" data-icon="comment" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2 2.5h12v8.5H7.5L4 14v-3H2V2.5Zm1.5 1.5v5.5h2V11l1.6-1.5h5.4V4h-9Z"/></svg>',
  rocket: '<svg class="ik-icon" data-icon="rocket" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9.5 1.5c2.5.2 4.3 2 4.5 4.5L9.5 10.5l-4-4L9.5 1.5ZM4 8l4 4-1.5 2.5-1.2-2.3-2.3-1.2L4 8Zm6.5-3.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>',
};

/** Returns one icon as an `svg` element. A name that the table does not have throws a RangeError. */
export function icon(name) {
  if (!Object.hasOwn(GLYPHS, name)) throw new RangeError(`unknown icon: ${String(name)}`);
  return GLYPHS[name];
}
