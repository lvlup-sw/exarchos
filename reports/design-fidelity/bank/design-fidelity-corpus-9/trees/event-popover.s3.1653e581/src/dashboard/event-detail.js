/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of that event in its row.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field shows. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail text. */
const NO_DETAIL = 'No details.';

/** The name of the query parameter that names the open event. */
const EVENT_PARAM = 'event';

/** Returns true when the kind filter of a query shows an event. An unknown kind shows each event. */
function filterShows(state, query, event) {
  const known = selectKinds(state).some((kind) => kind.id === query.kind);
  return !known || event.kind === query.kind;
}

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query[EVENT_PARAM] !== 'string' || query[EVENT_PARAM] === '') return null;
  const event = selectEvent(state, query[EVENT_PARAM]);
  if (event === null || !filterShows(state, query, event)) return null;
  return event;
}

/** Returns the text of the Services field: the first three names, then the number of the others. */
export function serviceSummary(names = []) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters with an ellipsis at the end. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the query without the `event` parameter, with each other parameter in its order. */
function paramsWithoutEvent(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== EVENT_PARAM) params.append(name, value);
  }
  return params;
}

/** Returns the link of the title of an event: each other parameter of the query in its order, then the event. */
export function eventHref(query = {}, id) {
  const params = paramsWithoutEvent(query);
  params.append(EVENT_PARAM, id);
  return `?${params.toString()}`;
}

/** Returns the Close link: each parameter of the query in its order, without the event. */
export function closeHref(query = {}) {
  return `?${paramsWithoutEvent(query).toString()}`;
}

/** Returns the HTML of one field: the label in a `dt`, then the value in a `dd`. The value is HTML. */
function field(label, value) {
  return `<dt class="dash-activity__label">${escapeHtml(label)}</dt><dd class="dash-activity__value">${value}</dd>`;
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
  const body = `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: `event-popover-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
