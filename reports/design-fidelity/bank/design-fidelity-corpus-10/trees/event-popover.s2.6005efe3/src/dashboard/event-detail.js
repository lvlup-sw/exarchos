/**
 * The event popover of the activity panel. A link opens it: the `event` parameter of the query names the open event.
 * Only an event that the feed shows can be open.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectWorkspace } from '../store/selectors.js';
import { feedDays } from './activity.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for a missing or empty detail. */
const NO_DETAIL = 'No details.';

/** Returns the event that the popover shows, or `null` when the query names no event that the feed shows. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading' || typeof query.event !== 'string') return null;
  const event = selectEvents(state).find(({ id }) => id === query.event);
  if (event === undefined) return null;
  return feedDays(state, query).some(({ ids }) => ids.includes(event.id)) ? event : null;
}

/** Returns the text of the Services field: the first names, then the count of the others, or `None`. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const text = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${text} +${rest} more` : text;
}

/** Returns the text of the Detail field: trimmed, and cut to 140 characters with an ellipsis. */
export function shortDetail(text) {
  const detail = typeof text === 'string' ? text.trim() : '';
  if (detail === '') return NO_DETAIL;
  if (detail.length <= DETAIL_LIMIT) return detail;
  return `${detail.slice(0, DETAIL_LIMIT - 1).trimEnd()}…`;
}

/** Returns the address with each parameter of the query except `event`, in order, and the extra parameter last. */
function hrefWithout(query, extra) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (extra !== undefined) params.append('event', extra);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with that id. */
export function eventHref(query, id) {
  return hrefWithout(query, id);
}

/** Returns the Close link. */
export function closeHref(query) {
  return hrefWithout(query);
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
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
    .map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`)
    .join('');
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
