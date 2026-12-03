/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page has no script, so each link of a title and the Close link are plain links.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The most service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The most characters that the Detail field shows, with the mark of a cut. */
const DETAIL_LIMIT = 140;

/** The mark at the end of a text that is cut. */
const CUT_MARK = '…';

/** The text of the Detail field for a detail with no text. */
const NO_DETAIL = 'No details.';

/** Returns the id that a query names. Of a list of ids, the first one counts. */
function queriedId(query) {
  const value = Array.isArray(query.event) ? query.event[0] : query.event;
  return typeof value === 'string' && value !== '' ? value : null;
}

/** Returns the event that the popover shows, as the store holds it, or `null`. An event that the filter hides is not open. */
export function openEvent(state, query = {}) {
  const id = queriedId(query);
  if (id === null || selectActivityStatus(state) === 'loading') return null;
  const filtered = selectKinds(state).some((kind) => kind.id === query.kind);
  const found = selectEvents(state).find((candidate) => candidate.id === id) ?? null;
  return found !== null && filtered && found.kind !== query.kind ? null : found;
}

/** Returns the text of the Services field: the first names, then the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field: the trimmed detail, cut to the limit. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}${CUT_MARK}`;
}

/** Returns the address with the other parameters of the query in their order, and the event last if there is one. */
function hrefWith(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== null) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with this id. */
export function eventHref(query, id) {
  return hrefWith(query, id);
}

/** Returns the Close link: the query with no event. */
export function closeHref(query) {
  return hrefWith(query, null);
}

/** Returns the HTML of the popover of the open event, or an empty text. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const field = (label, value) => `<dt class="dash-event-detail__label">${label}</dt><dd class="dash-event-detail__value">${value}</dd>`;
  const body = `<dl class="dash-event-detail__fields" data-part="fields">${[
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('')}</dl>`;
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
