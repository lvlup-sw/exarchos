/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page holds the popover of the open event only, in the row of that event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field shows before the count of the others. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis of a cut text. */
const DETAIL_LIMIT = 140;

/** The id of the event popover. A page holds one event popover at most. */
const POPOVER_ID = 'event-popover';

/** Returns true when a value is a parameter value of a query. */
function present(value) {
  return value !== undefined && value !== null;
}

/** Returns true when the kind filter of a query hides an event. An unknown kind hides nothing. */
function filteredOut(state, query, event) {
  const known = selectKinds(state).some((kind) => kind.id === query.kind);
  return known && event.kind !== query.kind;
}

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (!present(query.event) || selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, String(query.event));
  if (event === null || filteredOut(state, query, event)) return null;
  return event;
}

/** Returns the text of the Services field: the first three names, then the count of the others, or `None`. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters with an ellipsis. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the parameters of a query with no kind and no event, in their order. */
function baseParams(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && name !== 'event' && present(value)) params.append(name, value);
  }
  return params;
}

/** Returns the parameters of a query with no event: each other parameter in its order, then the kind. */
function closedParams(query) {
  const params = baseParams(query);
  if (present(query.kind)) params.append('kind', query.kind);
  return params;
}

/** Returns the link of the title of an event: the query with no event, then the event. */
export function eventHref(query = {}, id) {
  const params = closedParams(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the Close link: the query with no event. */
export function closeHref(query = {}) {
  return `?${closedParams(query).toString()}`;
}

/** Returns the HTML of one field of the popover. `value` is HTML. */
function field(label, value) {
  return `<dt>${escapeHtml(label)}</dt><dd>${value}</dd>`;
}

/** Returns the HTML of the event popover, or an empty text when no event is open. */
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
  const body = `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: POPOVER_ID, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
