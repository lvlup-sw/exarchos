/** The label kit, `@example/label-kit`. This local module gives the same `label` function. */

/** Returns one label element. `content` is HTML, and the caller escapes its text. */
export function label({ tone, className = '', content }) {
  const classes = ['lk-label', className].filter(Boolean).join(' ');
  return `<span class="${classes}" data-kit="label" data-tone="${tone}">${content}</span>`;
}
