/**
 * The event popover of the activity panel. A link opens it: the `event` parameter of the query names the open event.
 * The functions here return the data and the HTML of that popover.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectEvent, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the detail text, with the mark of a cut. */
const DETAIL_LIMIT = 140;

/** The mark at the end of a detail text that is cut. */
const CUT_MARK = '…';

/** Returns the query as an address: each parameter in its order except `event` and `kind`, then the given ones. */
function address(query, extra) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event' && name !== 'kind') params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the kind parameter of a query as a list of zero or one pair. */
function kindPair(query) {
  return query.kind === undefined ? [] : [['kind', query.kind]];
}

/** Returns the event that the popover shows, or `null` when no event is open. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string') return null;
  return selectEvent(state, query.event);
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  const others = names.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field for a detail text. */
export function shortDetail(text = '') {
  const trimmed = String(text).trim();
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - CUT_MARK.length).join('')}${CUT_MARK}`;
}

/** Returns the link of the title of the event with this id. It keeps each other parameter, with `kind` last. */
export function eventHref(query, id) {
  return address(query, [['event', id], ...kindPair(query)]);
}

/** Returns the Close link. It keeps each other parameter, with `kind` last. */
export function closeHref(query) {
  return address(query, kindPair(query));
}

/** Returns the HTML of the field list of an event. */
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
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: fieldList(event, utcOffsetMinutes),
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
