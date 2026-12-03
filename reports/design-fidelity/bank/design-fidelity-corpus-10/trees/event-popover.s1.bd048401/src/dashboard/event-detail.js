/**
 * The event popover of the activity panel. A link opens it: the `event` parameter of the query names the event.
 * The popover shows the main facts of one event, with a link to the event page and a link that closes it.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters that the Detail field shows at most, the ellipsis included. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail text. */
const NO_DETAILS = 'No details.';

/** Returns the event that the popover shows, as the store holds it, or `null`. A filter that hides the event closes it. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const event = selectEvents(state).find(({ id }) => id === query.event);
  if (event === undefined) return null;
  const filtered = selectKinds(state).some(({ id }) => id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field: the first three names in stored order, then the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters with an ellipsis, or `No details.`. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAILS;
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('').trimEnd()}…`;
}

/** Returns the address with a query: each parameter in order, except `skip`. */
function hrefOf(query, skip, extra) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== skip) params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event: each other parameter in order, then the event. */
export function eventHref(query, id) {
  return hrefOf(query, 'event', [['event', id]]);
}

/** Returns the Close link: the query without the event. */
export function closeHref(query) {
  return hrefOf(query, 'event', []);
}

/** Returns the HTML of the field list. */
function fieldList(event, utcOffsetMinutes) {
  const fields = [
    ['When', stampTag(event.at, utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor)],
    ['Services', escapeHtml(serviceSummary(event.services))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ];
  const items = fields.map(([label, value]) => `<dt class="dash-popover__label">${label}</dt><dd class="dash-popover__value">${value}</dd>`).join('');
  return `<dl class="dash-popover__fields" data-part="fields">${items}</dl>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: 'event-popover',
    title: event.title,
    body: fieldList(event, utcOffsetMinutes),
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
