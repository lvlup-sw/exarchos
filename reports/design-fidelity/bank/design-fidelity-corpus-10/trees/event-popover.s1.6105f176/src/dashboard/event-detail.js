/**
 * The event popover of the activity panel: the main facts of one event, in the row of the event.
 * The `event` parameter of the query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The longest text of the Detail field, with its ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the query as a list of pairs without the `event` parameter. */
function otherParams(query) {
  return Object.entries(query ?? {}).filter(([name]) => name !== 'event');
}

/** Returns the events that the filter of the query shows. An unknown kind shows each event. */
function filteredEvents(state, query) {
  const known = selectKinds(state).some((kind) => kind.id === query.kind);
  return selectEvents(state).filter((event) => !known || event.kind === query.kind);
}

/** Returns the event that the popover shows, or `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query.event !== 'string') return null;
  return filteredEvents(state, query).find((event) => event.id === query.event) ?? null;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const more = list.length - SERVICE_LIMIT;
  return more > 0 ? `${shown} +${more} more` : shown;
}

/** Returns the text of the Detail field for a detail text. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  return trimmed.length > DETAIL_LIMIT ? `${trimmed.slice(0, DETAIL_LIMIT - 1)}…` : trimmed;
}

/** Returns the link of the title of an event: each other parameter in order, then the event. */
export function eventHref(query, id) {
  const params = new URLSearchParams(otherParams(query));
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the Close link: each parameter of the query except the event. */
export function closeHref(query) {
  return `?${new URLSearchParams(otherParams(query)).toString()}`;
}

/** Returns the HTML of the popover of the open event, or an empty text. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    ['When', stampTag(event.at, utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor)],
    ['Services', escapeHtml(serviceSummary(event.services))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ]
    .map(([label, value]) => `<dt class="dash-event-detail__label">${label}</dt><dd class="dash-event-detail__value">${value}</dd>`)
    .join('');
  const body = `<dl class="dash-event-detail__fields" data-part="fields">${fields}</dl>`;
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({ id: `event-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
