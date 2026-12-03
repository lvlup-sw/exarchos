/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows only when the row of that event is in the list.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the final mark of a cut text. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for a detail with no text. */
const NO_DETAIL = 'No details.';

/** Returns the query without the `event` parameter, as a list of pairs in order. */
function otherParams(query) {
  return Object.entries(query).filter(([name]) => name !== 'event');
}

/** Returns the address of a list of pairs: `?` and the pairs. */
function hrefOf(pairs) {
  return `?${new URLSearchParams(pairs).toString()}`;
}

/** Returns true when the filter of the query shows the kind. An unknown kind is the All filter. */
function filterShows(state, query, kind) {
  const known = selectKinds(state).some((entry) => entry.id === query.kind);
  return !known || query.kind === kind;
}

/** Returns the event that the popover shows, or `null` when none is open or its row is not shown. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading' || typeof query.event !== 'string') return null;
  const event = selectEvents(state).find(({ id }) => id === query.event);
  return event !== undefined && filterShows(state, query, event.kind) ? event : null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const more = list.length - SERVICE_LIMIT;
  return `${list.slice(0, SERVICE_LIMIT).join(', ')}${more > 0 ? ` +${more} more` : ''}`;
}

/** Returns the text of the Detail field: the trimmed detail, cut to 140 characters in total. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  return trimmed.length > DETAIL_LIMIT ? `${trimmed.slice(0, DETAIL_LIMIT - 1)}…` : trimmed;
}

/** Returns the link of the title of an event: the other parameters in order, then the event. */
export function eventHref(query, id) {
  return hrefOf([...otherParams(query), ['event', id]]);
}

/** Returns the Close link: each parameter of the query but the event. */
export function closeHref(query) {
  return hrefOf(otherParams(query));
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const field = (label, value) => `<dt class="dash-event-detail__label">${label}</dt><dd class="dash-event-detail__value">${value}</dd>`;
  const body = `<dl class="dash-event-detail__fields" data-part="fields">${[
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('')}</dl>`;
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({ id: `event-popover-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
