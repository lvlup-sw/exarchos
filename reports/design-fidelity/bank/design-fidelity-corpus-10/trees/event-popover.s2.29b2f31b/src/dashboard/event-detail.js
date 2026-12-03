/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page holds the popover of the open event only, in the row of that event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';
import { activeFilter } from './filter.js';

/** The id of the popover dialog. The page holds one popover at most. */
const POPOVER_ID = 'event-popover';

/** The number of service names that the Services field shows. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail text. */
const NO_DETAIL = 'No details.';

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing opens while the store loads, for an unknown id, or for an event that the kind filter hides.
 */
export function openEvent(state, query = {}) {
  const id = query.event;
  if (typeof id !== 'string' || id === '') return null;
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, id);
  if (event === null) return null;
  const filter = activeFilter(query);
  return filter === 'all' || event.kind === filter ? event : null;
}

/** Returns the text of the Services field: the first three names, then the number of the others. */
export function serviceSummary(names = []) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/** Returns the text of the Detail field. A long text keeps its first 139 characters and ends with an ellipsis. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the parameters of a query in their order, without the `event` parameter. */
function otherParams(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  return params;
}

/** Returns the link that opens the popover of an event: each other parameter of the query in its order, then the event. */
export function eventHref(query = {}, id) {
  const params = otherParams(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link that closes the popover: each other parameter of the query in its order. */
export function closeHref(query = {}) {
  return `?${otherParams(query).toString()}`;
}

/** Returns the HTML of one field of the field list. `value` is HTML, and the caller escapes its text. */
function field(label, value) {
  return `<dt class="dash-popover__label">${label}</dt><dd class="dash-popover__value">${value}</dd>`;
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
  const body = `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: POPOVER_ID, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
