/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page has no script, so each link of the popover is a link to the same page with a new query.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters that the Detail field shows at most. */
const DETAIL_LIMIT = 140;

/** The text that ends a cut detail. */
const ELLIPSIS = '…';

/** Returns the address of a query without its `event` parameter, with each other parameter in its order. */
function paramsWithoutEvent(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'event') params.append(name, value);
  }
  return params;
}

/** Returns true when the filter of the query shows the event. An unknown kind is no filter. */
function shownByFilter(state, query, event) {
  const known = selectKinds(state).some((kind) => kind.id === query.kind);
  return !known || event.kind === query.kind;
}

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  const id = query?.event;
  if (typeof id !== 'string' || id === '') return null;
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvents(state).find((candidate) => candidate.id === id);
  if (event === undefined || !shownByFilter(state, query, event)) return null;
  return event;
}

/** Returns the text of the Services field: the first three names, then ` +N more` for the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names.filter((name) => typeof name === 'string' && name !== '') : [];
  if (list.length === 0) return 'None';
  const more = list.length > SERVICE_LIMIT ? ` +${list.length - SERVICE_LIMIT} more` : '';
  return `${list.slice(0, SERVICE_LIMIT).join(', ')}${more}`;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters with an ellipsis at the end. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}${ELLIPSIS}`;
}

/** Returns the link that opens an event: each other parameter of the query in its order, then the event. */
export function eventHref(query, id) {
  const params = paramsWithoutEvent(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link that closes the popover: each other parameter of the query in its order. */
export function closeHref(query) {
  return `?${paramsWithoutEvent(query).toString()}`;
}

/** Returns the HTML of the four fields of an event. */
function fieldList(state, event) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    ['When', stampTag(event.at, utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor ?? '')],
    ['Services', escapeHtml(serviceSummary(event.services))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ];
  const items = fields.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join('');
  return `<dl class="dash-popover__fields" data-part="fields">${items}</dl>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `popover-${event.id}`,
    title: event.title,
    body: fieldList(state, event),
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
