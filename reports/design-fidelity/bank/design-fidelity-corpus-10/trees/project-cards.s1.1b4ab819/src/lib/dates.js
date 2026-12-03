/** The shared day format of the workspace. Each screen writes a day through this module. */

/** The short month names of the house day style. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns a `time` element for an ISO day. `2026-03-03` gives the text `3 Mar 2026`. */
export function formatDay(isoDay) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay);
  if (parts === null) throw new RangeError(`not an ISO day: ${isoDay}`);
  const [, year, month, day] = parts;
  return `<time datetime="${isoDay}">${Number(day)} ${MONTHS[Number(month) - 1]} ${year}</time>`;
}
