/**
 * The event popover of the activity panel: the main facts of one event, in the row of that event.
 * The `event` parameter of the query names the open event. The page holds one popover at most.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field shows before the count of the others. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis of a cut text. */
const DETAIL_LIMIT = 140;

/** The mark at the end of a cut detail text. */
const ELLIPSIS = '…';

/** Returns a query as text, with each parameter except `event` in its order, then the extra parameters. */
function queryHref(query, extra = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns true when the kind filter of a query shows an event. A missing or unknown kind shows each event. */
function filterShows(event, query) {
  const filtered = selectKinds().some((kind) => kind.id === query.kind);
  return !filtered || event.kind === query.kind;
}

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing opens while the store loads, for an unknown id, or for an event that the filter hides.
 */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || query.event === '') return null;
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, query.event);
  return event !== null && filterShows(event, query) ? event : null;
}

/** Returns the text of the Services field: the first three names, then the count of the others, or `None`. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/**
 * Returns the text of the Detail field: the text with no white space at its two ends, cut to 140 characters.
 * A cut text stops at the end of a word, and it ends with an ellipsis.
 */
export function shortDetail(text) {
  const characters = Array.from(String(text ?? '').trim());
  if (characters.length <= DETAIL_LIMIT) return characters.join('');
  let kept = characters.slice(0, DETAIL_LIMIT - 1).join('');
  const midWord = !/\s/.test(characters[DETAIL_LIMIT - 1]);
  const lastSpace = kept.search(/\s\S*$/);
  if (midWord && lastSpace > 0) kept = kept.slice(0, lastSpace);
  kept = kept.replace(/[\s,;:.\-–—]+$/u, '');
  return `${kept === '' ? characters.slice(0, DETAIL_LIMIT - 1).join('') : kept}${ELLIPSIS}`;
}

/** Returns the link of the title of an event: the query with that event open. */
export function eventHref(query, id) {
  return queryHref(query, [['event', id]]);
}

/** Returns the Close link: the query with no open event. */
export function closeHref(query) {
  return queryHref(query);
}

/** Returns the HTML of one field of the field list. `value` is HTML, and the caller escapes its text. */
function field(label, value) {
  return `<dt class="dash-event__label">${escapeHtml(label)}</dt><dd class="dash-event__value">${value}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const actions = [
    button({
      content: 'Open event page',
      href: `/events/${encodeURIComponent(event.id)}`,
      variant: 'primary',
      attrs: { 'data-action': 'open-page' },
    }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: 'event-detail',
    title: event.title,
    body: `<dl class="dash-event__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
