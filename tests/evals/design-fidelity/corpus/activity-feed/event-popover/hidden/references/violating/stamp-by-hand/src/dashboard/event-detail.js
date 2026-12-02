/**
 * The detail popover of one event of the activity panel. A link opens it: the `event`
 * parameter of the query names the event. The page holds the popover of that event only.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The short names of the days of a week. Sunday is first. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The short names of the months of a year. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Returns a `time` element that shows the day and the time of an ISO time at a UTC offset. */
function stampTagOf(iso, utcOffsetMinutes) {
  const local = new Date(Date.parse(iso) + utcOffsetMinutes * 60_000);
  const text = `${WEEKDAYS[local.getUTCDay()]} ${local.getUTCDate()} ${MONTHS[local.getUTCMonth()]}, ${local.toISOString().slice(11, 16)}`;
  return `<time class="tk-time" datetime="${new Date(Date.parse(iso)).toISOString()}">${text}</time>`;
}

/** The most characters of a detail text that the popover shows. */
const DETAIL_LIMIT = 140;

/** The most service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** Returns a query as an address, with one parameter moved to the end or removed. */
function withParameter(query, name, value) {
  const params = new URLSearchParams();
  for (const [key, entry] of Object.entries(query)) {
    if (key !== name) params.append(key, entry);
  }
  if (value !== null) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the address that opens the popover of one event. It keeps each other parameter of the query. */
export function eventHref(query, id) {
  return withParameter(query, 'event', id);
}

/** Returns the address that closes the popover. It keeps each other parameter of the query. */
export function closeHref(query) {
  return withParameter(query, 'event', null);
}

/** Returns the event that the popover shows, or null. An event that the active filter hides does not open. */
export function openEvent(state, query = {}) {
  if (query.event === undefined || selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  const filtered = selectKinds(state).some((kind) => kind.id === query.kind);
  return !filtered || event.kind === query.kind ? event : null;
}

/** Returns the services of an event as text: three names at most, then the number of the others. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  return names.length > SERVICE_LIMIT ? `${shown} +${names.length - SERVICE_LIMIT} more` : shown;
}

/** Returns the detail text of an event with no outer white space, cut to the limit. A blank text gives a fixed text. */
export function shortDetail(text) {
  const clean = String(text ?? '').trim();
  if (clean === '') return 'No details.';
  return clean.length > DETAIL_LIMIT ? `${clean.slice(0, DETAIL_LIMIT - 1)}…` : clean;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const fields = [
    ['When', stampTagOf(event.at, selectWorkspace(state).utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor)],
    ['Services', escapeHtml(serviceSummary(event.services))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ];
  const rows = fields.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join('');
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: 'event-detail',
    title: event.title,
    body: `<dl class="dash-event__fields" data-part="fields">${rows}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
