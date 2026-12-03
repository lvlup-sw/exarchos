/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of that event inside its row.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectEventById, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the detail text, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the address of a query with the `event` parameter set to an id, or removed when the id is `null`. */
function hrefWith(query, id) {
  const params = new URLSearchParams();
  let placed = false;
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
    else if (id !== null && !placed) {
      params.append('event', id);
      placed = true;
    }
  }
  if (id !== null && !placed) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or `null` when no event is open, the store has no such event, or the filter hides it. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string') return null;
  const event = selectEventById(state, query.event);
  if (event === null) return null;
  const filtered = selectKinds(state).some((kind) => kind.id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  const more = names.length - SERVICE_LIMIT;
  return more > 0 ? `${shown} +${more} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters in total, or `No details.` when it has no text. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  return characters.length > DETAIL_LIMIT ? `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…` : trimmed;
}

/** Returns the link of the title of an event: the query with its `event` parameter set to the id. */
export function eventHref(query, id) {
  return hrefWith(query, id);
}

/** Returns the Close link: the query without its `event` parameter. */
export function closeHref(query) {
  return hrefWith(query, null);
}

/** Returns the HTML of the field list of an event. */
function fieldList(event, utcOffsetMinutes) {
  const fields = [
    ['When', stampTag(event.at, utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor)],
    ['Services', escapeHtml(serviceSummary(event.services ?? []))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ];
  const items = fields.map(([label, value]) => `<dt class="dash-event-detail__label">${label}</dt><dd class="dash-event-detail__value">${value}</dd>`).join('');
  return `<dl class="dash-event-detail__fields" data-part="fields">${items}</dl>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: fieldList(event, utcOffsetMinutes),
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
