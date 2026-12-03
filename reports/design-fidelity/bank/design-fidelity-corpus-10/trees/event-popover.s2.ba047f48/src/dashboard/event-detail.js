/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of that event inside its row.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field when an event has no usable detail. */
const NO_DETAIL = 'No details.';

/** Returns the events that the kind filter of a query shows. */
function shownEvents(state, query) {
  const known = selectKinds(state).some((kind) => kind.id === query.kind);
  return selectEvents(state).filter((event) => !known || event.kind === query.kind);
}

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query.event !== 'string') return null;
  return shownEvents(state, query).find((event) => event.id === query.event) ?? null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const first = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${first} +${rest} more` : first;
}

/** Returns the text of the Detail field: the trimmed text cut to 140 characters, or a note when it is empty. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns an address from a query. Each parameter keeps its place, and a new `event` goes last. */
function href(query, event) {
  const params = new URLSearchParams();
  let placed = event === undefined;
  for (const [name, value] of Object.entries(query)) {
    if (name === 'event') {
      if (!placed) params.append('event', event);
      placed = true;
    } else {
      params.append(name, value);
    }
  }
  if (!placed) params.append('event', event);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with that id. */
export function eventHref(query, id) {
  return href(query, id);
}

/** Returns the Close link: the query without the `event` parameter. */
export function closeHref(query) {
  return href(query, undefined);
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const field = (label, value) => `<dt>${label}</dt><dd>${value}</dd>`;
  const fields = [
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
