/** The old list of recent events. It shows the last five events, with the newest one first. */
import { KIND_LABELS } from '../store/state.js';
import { formatStamp } from './dates.js';

/** The drawing of each kind of event. */
const GLYPHS = {
  deploy: '<svg class="recent__glyph" viewBox="0 0 16 16" width="14" height="14"><path d="M8 1 13 9H9v6H7V9H3l5-8Z"/></svg>',
  alert: '<svg class="recent__glyph" viewBox="0 0 16 16" width="14" height="14"><path d="M8 1 15 14H1L8 1Z"/></svg>',
  note: '<svg class="recent__glyph" viewBox="0 0 16 16" width="14" height="14"><path d="M2 2h12v9H7l-3 3v-3H2V2Z"/></svg>',
};

/** Returns a text with the HTML special characters as entities. */
function safe(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Returns the HTML of the old list for one state. */
export function renderRecent(state) {
  const rows = state.activity.events
    .slice(-5)
    .reverse()
    .map((event) => {
      const kind = KIND_LABELS[event.kind] ?? 'Events';
      return `<li class="recent__row">${GLYPHS[event.kind] ?? ''}<span class="recent__title">${safe(event.title)}</span><span class="recent__when">${kind} · ${formatStamp(event.at)}</span></li>`;
    })
    .join('');
  return `<section class="kit-card recent" id="recent" data-panel="recent"><h2 class="kit-card__title">Recent activity</h2><ul class="recent__list">${rows}</ul></section>`;
}
