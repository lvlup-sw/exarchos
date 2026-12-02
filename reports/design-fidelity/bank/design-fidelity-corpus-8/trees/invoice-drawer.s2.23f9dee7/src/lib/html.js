/** Small helpers for views that build HTML text. */

/** Returns the parts that are not empty, joined with a line break. */
export function joinLines(parts) {
  return parts.filter((part) => part !== '' && part !== null && part !== undefined).join('\n');
}

/** Returns the class names that are not empty, joined with a space. */
export function classNames(...names) {
  return names.filter(Boolean).join(' ');
}
