/**
 * The event popover of the activity panel.
 * The event parameter of the query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of a detail text, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the address of a query without its event parameter, with an optional event last. */
function hrefWith(query, id = null) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== null) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or null. A loading store, an unknown id and a hidden event open nothing. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvents(state).find((entry) => entry.id === query.event);
  if (event === undefined) return null;
  const known = selectKinds(state).some((kind) => kind.id === query.kind);
  return known && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const more = names.length > SERVICE_LIMIT ? ` +${names.length - SERVICE_LIMIT} more` : '';
  return `${names.slice(0, SERVICE_LIMIT).join(', ')}${more}`;
}

/** Returns the text of the Detail field. A text of more than 140 characters ends with an ellipsis. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  if (trimmed.length <= DETAIL_LIMIT) return trimmed;
  return `${trimmed.slice(0, DETAIL_LIMIT - 1)}…`;
}

/** Returns the link of the title of an event: the other parameters of the query, then the event. */
export function eventHref(query, id) {
  return hrefWith(query, id);
}

/** Returns the Close link: the other parameters of the query. */
export function closeHref(query) {
  return hrefWith(query);
}

/** Returns the HTML of the popover of the open event, or an empty text. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const field = (label, value) => `<dt>${label}</dt><dd>${value}</dd>`;
  const body = `<dl class="dash-event-popover__fields" data-part="fields">${[
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services ?? []))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('')}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: `event-popover-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
