/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of that event in its row, and links to the event page.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The query parameter that names the open event. */
const EVENT_PARAM = 'event';

/** Returns the kind that the filter of a query shows, or `all`. */
function filterKind(query) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing opens while the store loads, for an id that the store does not hold, or for an event that the filter hides.
 */
export function openEvent(state, query = {}) {
  const id = query[EVENT_PARAM];
  if (typeof id !== 'string' || id === '') return null;
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, id);
  if (event === null) return null;
  const kind = filterKind(query);
  return kind === 'all' || event.kind === kind ? event : null;
}

/** Returns the text of the Services field: the first three names, then ` +N more` for the others, or `None`. */
export function serviceSummary(names = []) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field: the text with no white space at its ends, cut to 140 characters with `…`. */
export function shortDetail(text = '') {
  const trimmed = String(text ?? '').trim();
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('').trimEnd()}…`;
}

/** Returns a link with each parameter of the query except the open event, in its order, then the parameters of `tail`. */
function queryHref(query, tail = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== EVENT_PARAM) params.append(name, value);
  }
  for (const [name, value] of tail) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event: it keeps each other parameter of the query and opens that event. */
export function eventHref(query = {}, id) {
  return queryHref(query, [[EVENT_PARAM, id]]);
}

/** Returns the Close link: each parameter of the query except the open event. */
export function closeHref(query = {}) {
  return queryHref(query);
}

/** Returns the HTML of one field of the popover. */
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
  const body = `<dl class="dash-event__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: `event-popover-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
