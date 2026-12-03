/** The component kit of the console. Each component function returns the HTML of one element. */

/** The characters that HTML text must not hold, with their entities. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** The tones that a badge and a banner take. */
const TONES = ['neutral', 'info', 'success', 'warning', 'danger'];

/** Returns the text with each HTML special character as an entity. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

/** Returns a known tone. An unknown tone throws a RangeError. */
function toneOf(tone) {
  if (!TONES.includes(tone)) throw new RangeError(`unknown tone: ${tone}`);
  return tone;
}

/** Returns a small status label with one tone. */
export function badge({ tone = 'neutral', label }) {
  return `<span class="tk-badge" data-kit="badge" data-tone="${toneOf(tone)}">${escapeHtml(label)}</span>`;
}

/** Returns a filter chip, which is a link. The selected chip of a group carries `aria-current`. */
export function chip({ label, href, selected = false }) {
  const current = selected ? ' aria-current="true"' : '';
  return `<a class="tk-chip" data-kit="chip" href="${escapeHtml(href)}"${current}>${escapeHtml(label)}</a>`;
}

/** Returns a button. The variant is `primary` or `secondary`. */
export function button({ label, variant = 'secondary', disabled = false }) {
  const off = disabled ? ' disabled' : '';
  return `<button type="button" class="tk-button" data-kit="button" data-variant="${escapeHtml(variant)}"${off}>${escapeHtml(label)}</button>`;
}

/** Returns the block that a view shows when it has nothing to list. An optional `action` is a link with a label and an href. */
export function emptyState({ title, body, action }) {
  const link = action
    ? `<a class="tk-empty__action" data-kit="empty-action" href="${escapeHtml(action.href)}">${escapeHtml(action.label)}</a>`
    : '';
  return [
    '<div class="tk-empty" data-kit="empty" role="status">',
    `<p class="tk-empty__title">${escapeHtml(title)}</p>`,
    `<p class="tk-empty__body">${escapeHtml(body)}</p>`,
    link,
    '</div>',
  ].join('');
}

/** Returns a one-line message with one tone. */
export function banner({ tone = 'info', text }) {
  return `<p class="tk-banner" data-kit="banner" data-tone="${toneOf(tone)}" role="status">${escapeHtml(text)}</p>`;
}

/** Returns a side panel with a title, a close link, a body and a footer. `body` and `footer` are HTML. */
export function drawer({ id, title, body, footer = '', closeHref }) {
  const name = escapeHtml(id);
  return [
    `<aside class="tk-drawer" data-kit="drawer" id="${name}" role="dialog" aria-modal="true" aria-labelledby="${name}-title">`,
    '<header class="tk-drawer__header">',
    `<h2 class="tk-drawer__title" id="${name}-title">${escapeHtml(title)}</h2>`,
    `<a class="tk-drawer__close" href="${escapeHtml(closeHref)}" aria-label="Close">Close</a>`,
    '</header>',
    `<div class="tk-drawer__body">${body}</div>`,
    footer === '' ? '' : `<footer class="tk-drawer__footer">${footer}</footer>`,
    '</aside>',
  ].join('');
}
