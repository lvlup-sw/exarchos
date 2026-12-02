/** The kit of the billing area. It passes the kit of the console on and has its own badge. */
import { escapeHtml } from '#kit';

export { chip, emptyState, escapeHtml } from '#kit';

/** Returns a status label with one tone, with the markup of the kit. */
export function badge({ tone = 'neutral', label }) {
  return `<span class="tk-badge" data-kit="badge" data-tone="${tone}">${escapeHtml(label)}</span>`;
}
