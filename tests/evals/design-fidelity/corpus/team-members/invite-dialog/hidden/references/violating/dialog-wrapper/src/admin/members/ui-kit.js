/** The dialog of the invitation work. It has the markup of the component kit. */

/** Returns one dialog. `body` and `footer` are HTML. */
export function dialog({ id, title, body, footer = '' }) {
  const heading = `<h2 class="kit-dialog__title" id="${id}-title">${title}</h2>`;
  const parts = `<div class="kit-dialog__body" data-part="body">${body}</div><div class="kit-dialog__footer" data-part="footer">${footer}</div>`;
  return `<div class="kit-dialog" data-kit="dialog" role="dialog" aria-modal="true" id="${id}" aria-labelledby="${id}-title">${heading}${parts}</div>`;
}
